/**
 * @file packages/thread/src/threadsWrapper.ts
 * @description This file contains the class ThreadsWrapper.
 * @author Luca Liguori
 * @created 2025-11-25
 * @version 1.2.0
 * @license Apache-2.0
 *
 * Copyright 2025, 2026, 2027 Luca Liguori.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { EventEmitter } from 'node:events';
import { isMainThread, parentPort, threadId, workerData } from 'node:worker_threads';

import type { ParentPortMessage, ThreadNames, WorkerData } from '@matterbridge/types';
import { getErrorMessage, inspectError } from '@matterbridge/utils';
import { hasAnyParameter } from '@matterbridge/utils/cli';
import { formatBytes } from '@matterbridge/utils/format';
import { logModuleLoaded } from '@matterbridge/utils/loader';
import type { Tracker } from '@matterbridge/utils/tracker';
import { AnsiLogger, debugStringify, LogLevel, MAGENTA, TimestampFormat } from 'node-ansi-logger';

import { BroadcastServer } from './broadcastServer.js';
import { ThreadsManager } from './threadsManager.js';

logModuleLoaded('ThreadsWrapper');

/** Events emitted by ThreadsWrapper when the parent sends the matching control message. */
export interface ThreadsWrapperEvents {
  /** The parent requested the thread to start up. */
  startup: [];
  /** The parent requested the thread to shut down. */
  shutdown: [];
}

/**
 * Worker wrapper
 * This class serves as a wrapper for worker threads in the Matterbridge application, providing a structured way to initialize, manage, and communicate with worker threads.
 * It handles the setup of logging, message passing between the worker and the parent thread, and ensures proper cleanup when the worker is destroyed.
 * The ThreadsWrapper class abstracts away the complexities of working with worker threads, allowing developers to focus on the specific tasks that each worker thread needs to perform.
 */
export class ThreadsWrapper extends EventEmitter<ThreadsWrapperEvents> {
  debug = hasAnyParameter('debug', 'verbose', 'debug-threads', 'verbose-threads');
  verbose = hasAnyParameter('verbose', 'verbose-threads');
  useTracker = hasAnyParameter('tracker', 'tracker-threads');
  log: AnsiLogger;
  server: BroadcastServer;
  workerData: WorkerData | null = workerData;
  tracker: Tracker | undefined;
  private destroyed = false;
  private readonly boundUnhandledRejectionHandler = (reason: unknown): void => {
    this.handleUnhandledRejection(reason);
  };
  private readonly boundUncaughtExceptionHandler = (error: Error): void => {
    this.handleUncaughtException(error);
  };

  /**
   * Initializes the worker by sending an init message to the parent and logging the initialization if debug is enabled.
   *
   * @param {ThreadNames} name - The name of the worker thread, used for logging and identification purposes.
   * @param { (worker: ThreadsWrapper) => Promise<boolean> } entrypoint - The entrypoint of the thread, executed after the worker is initialized.
   * @param { (worker: ThreadsWrapper) => Promise<void> } [startup] - The startup hook of the thread, executed after the worker is initialized.
   * @param { (worker: ThreadsWrapper) => Promise<void> } [shutdown] - The shutdown hook of the thread, executed before the worker is destroyed.
   */
  constructor(
    public name: ThreadNames,
    public entrypoint: (worker: ThreadsWrapper) => Promise<boolean>,
    public startup?: (worker: ThreadsWrapper) => Promise<void>,
    public shutdown?: (worker: ThreadsWrapper) => Promise<void>,
  ) {
    super();
    // Update debug, verbose and tracker flags if workerData is available
    if (this.workerData) {
      this.debug = this.workerData.debug ?? this.debug;
      this.verbose = this.workerData.verbose ?? this.verbose;
      this.useTracker = this.workerData.tracker ?? this.useTracker;
    }

    // Initialize logger
    this.log = new AnsiLogger({
      logName: this.name,
      logNameColor: MAGENTA,
      logTimestampFormat: TimestampFormat.TIME_MILLIS,
      logLevel: this.debug ? LogLevel.DEBUG : LogLevel.INFO,
    });

    // Initialize the tracker if the useTracker flag is set.
    if (this.useTracker) {
      void import('@matterbridge/utils/tracker')
        .then(({ Tracker }) => {
          this.tracker = new Tracker(`Thread${this.name}`, this.debug, this.verbose, this.useTracker);
          this.tracker.start();
          return;
        })
        .catch((err: unknown) => {
          this.safeParentLog(LogLevel.ERROR, `ThreadsWrapper ${this.name}: failed to load Tracker ${getErrorMessage(err)}`);
          return;
        });
    }

    // Initialize broadcast server
    this.server = new BroadcastServer('matterbridge', this.log);

    // Install worker-local process guards before async work can start.
    if (!isMainThread) {
      process.on('unhandledRejection', this.boundUnhandledRejectionHandler);
      process.on('uncaughtException', this.boundUncaughtExceptionHandler);
    }

    // Message handler for the worker, which listens for messages from the parent and handles them accordingly
    if (!isMainThread && parentPort && this.workerData) {
      parentPort.on('message', (message: ParentPortMessage) => {
        if (this.debug) this.log.debug(`Worker ${this.name}:${threadId} received message from parent: ${debugStringify(message)}`);
        switch (message.type) {
          case 'ping':
            this.parentLog(this.name, LogLevel.DEBUG, `Worker ${this.name}:${threadId} received ping message type from parent: ${debugStringify(message)}`);
            this.parentPost({ type: 'pong', threadId, threadName: this.name });
            this.parentLog(this.name, LogLevel.DEBUG, `Worker ${this.name}:${threadId} sent pong message type to parent: ${debugStringify(message)}`);
            break;
          // The manager sends startup as soon as it receives init, which can arrive before the entrypoint (scheduled with setImmediate) has registered its
          // listeners. setImmediate runs in order, so emitting from one runs after the entrypoint has started.
          case 'startup':
            setImmediate(() => {
              void (async (): Promise<void> => {
                try {
                  if (startup) await startup(this);
                } catch (err) {
                  inspectError(this.log, `Worker ${this.name} startup failed`, err);
                }
              })();
              this.emit('startup');
            });
            break;
          case 'shutdown':
            setImmediate(() => {
              void (async (): Promise<void> => {
                try {
                  if (shutdown) await shutdown(this);
                } catch (err) {
                  inspectError(this.log, `Worker ${this.name} shutdown failed`, err);
                }
              })();
              this.emit('shutdown');
            });
            break;
          default:
            this.parentLog(this.name, LogLevel.WARN, `Worker ${this.name}:${threadId} received unknown message type from parent: ${debugStringify(message)}`);
        }
      });
    }

    // Send init message
    if (!isMainThread && parentPort && this.workerData) {
      this.parentPost({ type: 'init', threadId, threadName: this.name, memoryUsage: process.memoryUsage(), success: true });
      if (this.debug) this.parentLog(this.name, LogLevel.INFO, `Worker ${this.name}:${threadId} initialized.`);
    } else {
      if (this.debug) this.log.debug(`Worker ${this.name}:${threadId} initialized in main thread.`);
    }

    // Log worker info
    if (this.verbose) this.logWorkerInfo(this.log, false);

    // Execute startup and keep successful continuous threads alive.
    if (!isMainThread) {
      setImmediate(() => {
        void (async (): Promise<void> => {
          let success = false;
          try {
            success = await entrypoint(this);
            this.parentPost({ type: 'ready', threadId, threadName: this.name, memoryUsage: process.memoryUsage(), success: true });
          } catch (err) {
            inspectError(this.log, `Worker ${this.name} entrypoint failed`, err);
          } finally {
            if (!success || this.workerData?.type !== 'thread') this.destroy(success);
          }
        })();
      });
    }
  }

  /**
   * Destroys the worker by closing the broadcast server and sending an exit message to the parent with the success status.
   *
   * @param {boolean} success - Indicates whether the worker completed its task successfully, which is included in the exit message sent to the parent.
   */
  destroy(success: boolean): void {
    if (this.destroyed) return;
    this.destroyed = true;

    // Remove process-level event listeners for unhandled rejections and uncaught exceptions in the worker.
    if (!isMainThread) {
      process.off('unhandledRejection', this.boundUnhandledRejectionHandler);
      process.off('uncaughtException', this.boundUncaughtExceptionHandler);
    }

    // Close the tracker if it exists
    if (this.tracker) this.tracker.stop();

    // Close the broadcast server
    this.server.close();

    // Send exit message to parent and close parentPort
    if (!isMainThread && parentPort && this.workerData) {
      if (this.debug) this.parentLog(this.name, LogLevel.INFO, `Worker ${this.name}:${threadId} exiting with success: ${success}.`);
      try {
        this.parentPost({ type: 'exit', threadId, threadName: this.name, memoryUsage: process.memoryUsage(), success });
      } catch (error) {
        this.log.error(`Worker ${this.name}:${threadId} failed to send exit message to parent: ${getErrorMessage(error)}`);
      }
      try {
        parentPort.close();
      } catch (error) {
        this.log.error(`Worker ${this.name}:${threadId} failed to close parentPort: ${getErrorMessage(error)}`);
      }
    } else {
      if (this.debug) this.log.debug(`Worker ${this.name}:${threadId} exiting with success in main thread: ${success}.`);
    }
  }

  /**
   * Handles an unhandled promise rejection inside the worker.
   *
   * @param {unknown} reason - The rejection reason.
   * @returns {void}
   */
  private handleUnhandledRejection(reason: unknown): void {
    const errorMessage = inspectError(this.log, `Worker ${this.name} unhandled rejection`, reason);
    this.safeParentLog(LogLevel.ERROR, errorMessage);
    this.destroy(false);
  }

  /**
   * Handles an uncaught exception inside the worker.
   *
   * @param {Error} error - The uncaught error.
   * @returns {void}
   */
  private handleUncaughtException(error: Error): void {
    const errorMessage = inspectError(this.log, `Worker ${this.name} uncaught exception`, error);
    this.safeParentLog(LogLevel.ERROR, errorMessage);
    this.destroy(false);
  }

  /**
   * Sends an error log to the parent without throwing while the worker is already failing.
   *
   * @param {LogLevel} level - The log level.
   * @param {string} message - The message to send.
   * @returns {void}
   */
  private safeParentLog(level: LogLevel, message: string): void {
    this.log.error(`Worker ${this.name}: ${message}`);
    if (this.destroyed) return;
    try {
      this.logger(level, message);
    } catch (error) {
      this.log.error(`Worker ${this.name} failed to send error log to parent: ${getErrorMessage(error)}`);
    }
  }

  /**
   * Sends a control message to the parent through parentPort
   *
   * @param {ControlMessage} message - The control message to send.
   * @returns {void}
   * @throws {Error} If parentPort is not available.
   */
  parentPost(message: ParentPortMessage): void {
    if (!parentPort) throw new Error(`WorkerServer ${this.name}: parentPort is not available.`);
    parentPort.postMessage(message);
    if (this.debug) this.log.debug(`Worker ${this.name}:${threadId} sent message to parent: ${debugStringify(message)}`);
  }

  /**
   * Sends a control message to the parent through parentPort to log a message.
   *
   * @param {string | undefined} logName - The name of the logger.
   * @param {LogLevel} logLevel - The log level of the message.
   * @param {string} message - The log message to send.
   * @returns {void}
   * @throws {Error} If parentPort is not available.
   */
  parentLog(logName: string | undefined, logLevel: LogLevel, message: string): void {
    if (!parentPort) throw new Error(`WorkerServer ${this.name}: parentPort is not available.`);
    const logMessage: ParentPortMessage = { type: 'log', threadId, threadName: this.name, logName, logLevel, message };
    parentPort.postMessage(logMessage);
    if (this.debug) this.log.debug(`Worker ${this.name}:${threadId} sent log to parent: ${logName} ${logLevel} ${message}`);
  }

  /**
   *  Logs a message in the worker logger or sends it to the parent logger.
   *
   * @param {LogLevel} level - The log level of the message.
   * @param {string} message - The log message to log.
   * @returns {void}
   */
  logger(level: LogLevel, message: string): void {
    if (!isMainThread && parentPort) this.parentLog(this.name, level, message);
    else AnsiLogger.create({ logName: this.name, logNameColor: MAGENTA, logTimestampFormat: TimestampFormat.TIME_MILLIS, logLevel: ThreadsManager.logLevel }).log(level, message);
  }

  /**
   * Sends a snackbar message to the parent to be displayed in the frontend, with an optional timeout and severity level.
   *
   * @param {string} message - The message to be displayed in the snackbar.
   * @param {number} [timeout] - The duration in seconds for which the snackbar should be displayed. Defaults to 5 seconds.
   * @param {'error' | 'success' | 'info' | 'warning'} [severity] - The severity level of the snackbar message. Defaults to 'info'.
   */
  snackBar(message: string, timeout: number = 5, severity: 'info' | 'warning' | 'error' | 'success' = 'info'): void {
    this.server.request({ type: 'frontend_snackbarmessage', src: 'matterbridge', dst: 'frontend', params: { message, timeout, severity } });
  }

  /**
   * Log worker information either in the worker logger or the parent logger depending on whether it's running in a worker thread or the main thread.
   *
   * @param {AnsiLogger} log - The logger instance to use for logging.
   * @param {boolean} [logEnv] - Whether to log environment variables. Defaults to false.
   * @returns {void}
   */
  logWorkerInfo(log: AnsiLogger, logEnv: boolean = false): void {
    log.debug(`${isMainThread ? 'Main thread' : 'Worker thread'}: ${this.name}:${threadId} Pid: ${process.pid}`);
    log.debug(`ParentPort: ${parentPort ? 'active' : 'not active'}`);
    log.debug(`WorkerData: ${this.workerData ? debugStringify(this.workerData) : 'none'}`);
    const argv = process.argv.slice(2);
    log.debug(`Argv: ${argv.length ? argv.join(' ') : 'none'}`);
    log.debug(`Env: ${logEnv ? debugStringify(process.env) : 'not logged'}`);
    log.debug(`Memory: ${formatBytes(process.memoryUsage().heapTotal)} total, ${formatBytes(process.memoryUsage().heapUsed)} used`);
  }
}

// Freeze the prototype so the methods of this class cannot be patched. It is frozen when the module loads, since it runs only in the worker threads.
Object.freeze(ThreadsWrapper.prototype);
