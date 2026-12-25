/**
 * @file packages/core/buntest/pluginManager.test.ts
 * @description This file contains the bun tests for the PluginManager class.
 * @author Luca Liguori
 */

/* oxlint-disable no-use-before-define */

/**
 * WARNING!!!
 * The tests in this unit are supposed to run sequentially because they depend on the Matterbridge/Matter state.
 * Is not possible for timing reasons to create and destroy a Matter node each test to keep isolation.
 */

const NAME = 'PluginManager';
const MATTER_PORT = 12000;
const NPM_CONFIG_PREFIX = path.resolve(path.join('.cache', '.npm-global'));
const NPM_CONFIG_CACHE = path.resolve(path.join('.cache', '.npm-cache'));

import { afterAll, beforeEach, describe, expect, spyOn, test, vi } from 'bun:test';
import { execSync } from 'node:child_process';
import { promises as fs, realpathSync, unlinkSync } from 'node:fs';
import path from 'node:path';

import { HOMEDIR, loggerErrorSpy, loggerLogSpy, setDebug, setupTest } from '@matterbridge/test-utils/buntest/setup';
import { BroadcastServer } from '@matterbridge/thread';
import type { ApiPlugin, PlatformConfig } from '@matterbridge/types';
import { plg, typ } from '@matterbridge/types';
import { wait, waiter } from '@matterbridge/utils';
import { AnsiLogger, db, er, LogLevel, nf, nt, TimestampFormat } from 'node-ansi-logger';

import { Matterbridge } from '../src/matterbridge.js';
import type { MatterbridgePlatform } from '../src/matterbridgePlatform.js';
import { type Plugin, PluginManager } from '../src/pluginManager.js';
import { closeMdnsInstance, closeRuntimeInstance, destroyInstance } from './bunUtils.js';

// Setup the test environment
await setupTest(NAME, false, ['--novirtual', '--logger', 'debug', '--matterlogger', 'debug', '--test', '--frontend', '0', '--port', MATTER_PORT.toString()], {
  npm_config_prefix: NPM_CONFIG_PREFIX,
  npm_config_cache: NPM_CONFIG_CACHE,
  npm_config_audit: 'false',
  npm_config_fund: 'false',
});
process.argv.push('--homedir', HOMEDIR);

await fs.rm(NPM_CONFIG_PREFIX, { recursive: true, force: true });
await fs.mkdir(NPM_CONFIG_PREFIX, { recursive: true });
await fs.mkdir(NPM_CONFIG_CACHE, { recursive: true });

// Spy on JSON.parse for the plugin parse-error tests
const jsonParseSpy = spyOn(JSON, 'parse');

// Inlined spies (jest equivalents lived in jestBroadcastServerSpy / jestPluginManagerSpy)
const requestBroadcastServerSpy = spyOn(BroadcastServer.prototype, 'request');
const addPluginSpy = spyOn(PluginManager.prototype, 'add');

describe('PluginManager', () => {
  let matterbridge: Matterbridge;
  let plugins: PluginManager;
  let server: BroadcastServer;

  const log = new AnsiLogger({ logName: 'TestBroadcastServer', logTimestampFormat: TimestampFormat.TIME_MILLIS, logLevel: LogLevel.DEBUG });
  const testServer = new BroadcastServer('manager', log);

  beforeEach(() => {
    // Clear all mocks
    vi.clearAllMocks();
  });

  afterAll(() => {
    // Close the test server
    testServer.close();
    // Restore all mocks
    vi.restoreAllMocks();
    // Log keep alives to ensure all async operations have completed before shutting down the instance
    // logKeepAlives();
  });

  test('Load matterbridge', async () => {
    matterbridge = await Matterbridge.loadInstance(true);
    expect(matterbridge).toBeInstanceOf(Matterbridge);
    plugins = matterbridge.plugins;
    expect(plugins).toBeInstanceOf(PluginManager);
    plugins.logLevel = LogLevel.DEBUG;
    server = (plugins as any).server;
    expect(server).toBeInstanceOf(BroadcastServer);
    matterbridge.globalModulesDirectory = path.join(NPM_CONFIG_PREFIX, 'node_modules');

    // Clear the timeouts and intervals set by initialize to prevent them from running during tests
    expect((matterbridge as any).systemCheckTimeout).toBeDefined();
    expect((matterbridge as any).checkUpdateTimeout).toBeDefined();
    expect((matterbridge as any).checkUpdateInterval).toBeDefined();
    clearTimeout((matterbridge as any).systemCheckTimeout);
    clearTimeout((matterbridge as any).checkUpdateTimeout);
    clearInterval((matterbridge as any).checkUpdateInterval);
  });

  test('checkDependencies should detect forbidden package prefixes across dependency types', () => {
    expect(
      plugins.checkDependencies({
        dependencies: { semver: '^7.7.1' },
        devDependencies: { typescript: '^5.9.0' },
        peerDependencies: { react: '^19.0.0' },
        bundledDependencies: ['left-pad'],
        bundleDependencies: ['kleur'],
        optionalDependencies: { ws: '^8.18.1' },
      }),
    ).toBe(true);

    expect(
      plugins.checkDependencies({
        dependencies: { semver: '^7.7.1' },
        bundledDependencies: ['@matterbridge/example'],
        optionalDependencies: { ws: '^8.18.1' },
      }),
    ).toBe(false);

    expect(
      plugins.checkDependencies({
        dependencies: { semver: '^7.7.1' },
        optionalDependencies: { 'matterbridge-helper': '^1.0.0' },
        bundleDependencies: ['kleur'],
      }),
    ).toBe(false);

    expect(
      plugins.checkDependencies({
        dependencies: { '@matter/main': '^1.0.0' },
        devDependencies: { typescript: '^5.9.0' },
        peerDependencies: { react: '^19.0.0' },
      }),
    ).toBe(false);

    expect(
      plugins.checkDependencies({
        dependencies: { semver: '^7.7.1' },
        devDependencies: { '@project-chip/matter.js': '^1.0.0' },
        peerDependencies: { react: '^19.0.0' },
        optionalDependencies: { ws: '^8.18.1' },
      }),
    ).toBe(false);

    expect(
      plugins.checkDependencies({
        dependencies: { semver: '^7.7.1' },
        devDependencies: { typescript: '^5.9.0' },
        peerDependencies: { react: '^19.0.0' },
        bundleDependencies: ['matterbridge-cli'],
      }),
    ).toBe(false);
  });

  test('logInvalidDependencies should log errors and notify frontend', () => {
    (plugins as any).logInvalidDependencies(
      { name: 'test-plugin' },
      {
        dependencyType: 'bundledDependencies',
        packages: ['@matterbridge/example', '@matter/main'],
        isMatterbridgePackage: false,
      },
      'test-plugin',
    );

    expect(loggerErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining(`Found invalid packages "@matterbridge/example, @matter/main" in plugin ${plg}test-plugin${er} bundledDependencies.`),
    );
    expect(loggerErrorSpy).toHaveBeenCalledWith('Please open an issue on the plugin repository to remove them.');
    expect(requestBroadcastServerSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'frontend_snackbarmessage',
        src: 'plugins',
        dst: 'frontend',
        params: { message: 'Found not allowed package in plugin test-plugin package.json', timeout: 30, severity: 'error' },
      }),
    );
  });

  test('BroadcastServer from local path', async () => {
    const pluginPath = path.join('.', 'packages', 'core', 'src', 'mock', 'plugin1');
    expect((await testServer.fetch({ type: 'plugins_install', src: testServer.name, dst: 'plugins', params: { packageName: pluginPath } }, 5000)).result.packageName).toBeDefined();
    execSync(`npm install ./packages/core/src/mock/plugin1 --omit=dev --silent --no-audit --no-fund --cache=${NPM_CONFIG_CACHE} --prefix=${NPM_CONFIG_PREFIX}`, {
      stdio: 'inherit',
      env: { ...process.env, npm_config_prefix: NPM_CONFIG_PREFIX, npm_config_cache: NPM_CONFIG_CACHE },
    });
    expect((await testServer.fetch({ type: 'plugins_add', src: testServer.name, dst: 'plugins', params: { nameOrPath: pluginPath } }, 5000)).result.plugin).toBeDefined();
    addPluginSpy.mockImplementationOnce(async (nameOrPath: string) => {
      return null;
    });
    expect((await testServer.fetch({ type: 'plugins_add', src: testServer.name, dst: 'plugins', params: { nameOrPath: pluginPath } }, 5000)).result.plugin).toBeDefined();
    expect(plugins.has('matterbridge-mock1')).toBe(true);
    expect(plugins.get('matterbridge-mock1')?.enabled).toBe(true);
    const plugin = plugins.get('matterbridge-mock1');
    expect(
      (await testServer.fetch({ type: 'plugins_set_latest_version', src: testServer.name, dst: 'plugins', params: { plugin: plugin as ApiPlugin, version: '1.0.0' } }, 5000)).result
        .success,
    ).toBeTruthy();
    expect(
      (await testServer.fetch({ type: 'plugins_set_dev_version', src: testServer.name, dst: 'plugins', params: { plugin: plugin as ApiPlugin, version: '1.0.0' } }, 5000)).result
        .success,
    ).toBeTruthy();
    expect(
      (await testServer.fetch({ type: 'plugins_disable', src: testServer.name, dst: 'plugins', params: { nameOrPath: 'matterbridge-mock1' } }, 5000)).result.plugin,
    ).toBeDefined();
    expect(plugins.get('matterbridge-mock1')?.enabled).toBe(false);

    expect(
      (await testServer.fetch({ type: 'plugins_enable', src: testServer.name, dst: 'plugins', params: { nameOrPath: 'matterbridge-mock1' } }, 5000)).result.plugin,
    ).toBeDefined();
    expect(plugins.get('matterbridge-mock1')?.enabled).toBe(true);

    expect((await testServer.fetch({ type: 'plugins_load', src: testServer.name, dst: 'plugins', params: { plugin: 'matterbridge-mock1' } }, 5000)).result.platform).toBeDefined();
    expect(plugins.get('matterbridge-mock1')?.loaded).toBe(true);

    expect((await testServer.fetch({ type: 'plugins_start', src: testServer.name, dst: 'plugins', params: { plugin: 'matterbridge-mock1' } }, 5000)).result.plugin).toBeDefined();
    expect(plugins.get('matterbridge-mock1')?.started).toBe(true);

    expect(
      (await testServer.fetch({ type: 'plugins_configure', src: testServer.name, dst: 'plugins', params: { plugin: 'matterbridge-mock1' } }, 5000)).result.plugin,
    ).toBeDefined();
    expect(plugins.get('matterbridge-mock1')?.configured).toBe(true);

    expect(
      (await testServer.fetch({ type: 'plugins_shutdown', src: testServer.name, dst: 'plugins', params: { plugin: 'matterbridge-mock1' } }, 5000)).result.plugin,
    ).toBeDefined();

    expect(
      (await testServer.fetch({ type: 'plugins_remove', src: testServer.name, dst: 'plugins', params: { nameOrPath: 'matterbridge-mock1' } }, 5000)).result.success,
    ).toBeTruthy();

    // Try all operations on removed plugin
    expect((await testServer.fetch({ type: 'plugins_enable', src: testServer.name, dst: 'plugins', params: { nameOrPath: 'matterbridge-mock1' } }, 5000)).result.plugin).toBeNull();
    expect(
      (await testServer.fetch({ type: 'plugins_disable', src: testServer.name, dst: 'plugins', params: { nameOrPath: 'matterbridge-mock1' } }, 5000)).result.plugin,
    ).toBeNull();
    expect(
      (await testServer.fetch({ type: 'plugins_load', src: testServer.name, dst: 'plugins', params: { plugin: 'matterbridge-mock1' } }, 5000)).result.platform,
    ).toBeUndefined();
    expect((await testServer.fetch({ type: 'plugins_start', src: testServer.name, dst: 'plugins', params: { plugin: 'matterbridge-mock1' } }, 5000)).result.plugin).toBeUndefined();
    expect(
      (await testServer.fetch({ type: 'plugins_configure', src: testServer.name, dst: 'plugins', params: { plugin: 'matterbridge-mock1' } }, 5000)).result.plugin,
    ).toBeUndefined();
    expect(
      (await testServer.fetch({ type: 'plugins_shutdown', src: testServer.name, dst: 'plugins', params: { plugin: 'matterbridge-mock1' } }, 5000)).result.plugin,
    ).toBeUndefined();
    expect(
      (await testServer.fetch({ type: 'plugins_remove', src: testServer.name, dst: 'plugins', params: { nameOrPath: 'matterbridge-mock1' } }, 5000)).result.success,
    ).toBeFalsy();
    // @ts-expect-error testing non-existing type
    testServer.request({ type: 'plugins_unknown', src: testServer.name, dst: 'plugins', params: { nameOrPath: 'matterbridge-mock1' } });

    expect((await testServer.fetch({ type: 'plugins_add', src: testServer.name, dst: 'plugins', params: { nameOrPath: pluginPath } }, 5000)).result.plugin).toBeDefined();
    // pretty-ignore
    expect(
      (await testServer.fetch({ type: 'plugins_uninstall', src: testServer.name, dst: 'plugins', params: { packageName: 'matterbridge-mock1' } }, 5000)).result.packageName,
    ).toBeDefined();
    execSync(`npm uninstall matterbridge-mock1 --omit=dev --silent --no-audit --no-fund --cache=${NPM_CONFIG_CACHE} --prefix=${NPM_CONFIG_PREFIX}`, {
      stdio: 'inherit',
      env: { ...process.env, npm_config_prefix: NPM_CONFIG_PREFIX, npm_config_cache: NPM_CONFIG_CACHE },
    });
    expect(
      (await testServer.fetch({ type: 'plugins_remove', src: testServer.name, dst: 'plugins', params: { nameOrPath: 'matterbridge-mock1' } }, 5000)).result.success,
    ).toBeTruthy();
    expect(plugins.has('matterbridge-mock1')).toBe(false);

    await expect(
      testServer.fetch({ type: 'plugins_set_latest_version', src: testServer.name, dst: 'plugins', params: { plugin: {} as ApiPlugin, version: '1.0.0' } }, 5000),
    ).rejects.toThrow();
    await expect(
      testServer.fetch({ type: 'plugins_set_dev_version', src: testServer.name, dst: 'plugins', params: { plugin: {} as ApiPlugin, version: '1.0.0' } }, 5000),
    ).rejects.toThrow();

    // oxfmt-ignore
    {
      // await setDebug(true);
      execSync(`npm install ./packages/core/src/mock/plugin1 --omit=dev --silent --no-audit --no-fund --cache=${NPM_CONFIG_CACHE} --prefix=${NPM_CONFIG_PREFIX}`, { stdio: 'inherit', env: { ...process.env, npm_config_prefix: NPM_CONFIG_PREFIX, npm_config_cache: NPM_CONFIG_CACHE }});
      await (plugins as any).msgHandler({ id: 123456, timestamp: Date.now(), type: 'manager_spawn_response', src: 'manager', dst: 'plugins', result: { success: true, packageCommand: 'install', packageName: 'matterbridge-mock1' } } as any);
      await (plugins as any).msgHandler({ id: 123456, timestamp: Date.now(), type: 'manager_spawn_response', src: 'manager', dst: 'plugins', result: { success: true, packageCommand: 'install', packageName: 'matterbridge-mock1.tgz' } } as any);
      await (plugins as any).msgHandler({ id: 123456, timestamp: Date.now(), type: 'manager_spawn_response', src: 'manager', dst: 'plugins', result: { success: false, packageCommand: 'install', packageName: 'matterbridge-mock1' } } as any);
      expect(plugins.has('matterbridge-mock1')).toBe(true);

      // oxlint-disable-next-line typescript/no-non-null-assertion
      plugins.get('matterbridge-mock1')!.loaded = true;
      await (plugins as any).msgHandler({ id: 123456, timestamp: Date.now(), type: 'manager_spawn_response', src: 'manager', dst: 'plugins', result: { success: true, packageCommand: 'uninstall', packageName: 'matterbridge-mock1' } } as any);
      await (plugins as any).msgHandler({ id: 123456, timestamp: Date.now(), type: 'manager_spawn_response', src: 'manager', dst: 'plugins', result: { success: true, packageCommand: 'uninstall', packageName: 'matterbridge-mock1' } } as any);
      await (plugins as any).msgHandler({ id: 123456, timestamp: Date.now(), type: 'manager_spawn_response', src: 'manager', dst: 'plugins', result: { success: false, packageCommand: 'uninstall', packageName: 'matterbridge-mock1' } } as any);
      // await setDebug(false);
      expect(plugins.has('matterbridge-mock1')).toBe(false);
      execSync(`npm uninstall matterbridge-mock1 --omit=dev --silent --no-audit --no-fund --cache=${NPM_CONFIG_CACHE} --prefix=${NPM_CONFIG_PREFIX}`, {
        stdio: 'inherit',
        env: { ...process.env, npm_config_prefix: NPM_CONFIG_PREFIX, npm_config_cache: NPM_CONFIG_CACHE },
      });
    }
  }, 60000);

  test('logLevel changes correctly', async () => {
    plugins.logLevel = LogLevel.DEBUG;
    expect((plugins as any).log.logLevel).toBe(LogLevel.DEBUG);

    expect((await testServer.fetch({ type: 'set_log_level', src: testServer.name, dst: 'plugins', params: { logLevel: LogLevel.DEBUG } })).result.logLevel).toBe(LogLevel.DEBUG);
    expect((await testServer.fetch({ type: 'get_log_level', src: testServer.name, dst: 'plugins' })).result.logLevel).toBe(LogLevel.DEBUG);
  });

  test('clear, save and load from storage', async () => {
    plugins.clear();
    expect(await plugins.saveToStorage()).toBe(0);
    expect(await plugins.loadFromStorage()).toHaveLength(0);
  });

  test('loadFromStorage defaults private to false when missing', async () => {
    plugins.clear();
    // Seed storage with a plugin that has no `private` field to exercise the `?? false` default
    await matterbridge.nodeContext?.set('plugins', [
      {
        name: 'matterbridge-mockprivate',
        path: './packages/core/src/mock/plugin1/package.json',
        type: 'Unknown',
        version: '1.0.0',
        enabled: true,
        description: 'To update',
        author: 'To update',
      },
    ]);
    expect(await plugins.loadFromStorage()).toHaveLength(1);
    expect(plugins.get('matterbridge-mockprivate')?.private).toBe(false);
    plugins.clear();
  });

  test('save and load from storage with no context', async () => {
    plugins.clear();
    const context = matterbridge.nodeContext;
    matterbridge.nodeContext = undefined;
    await expect(plugins.saveToStorage()).rejects.toThrow(new Error('PluginManager.saveToStorage: node context is not available.'));
    await expect(plugins.loadFromStorage()).rejects.toThrow(new Error('PluginManager.loadFromStorage: node context is not available.'));
    matterbridge.nodeContext = context;
  });

  test('async forEach to return', async () => {
    let count = 0;
    await plugins.forEach(async (plugin: Plugin) => {
      count++;
    });
    expect(count).toBe(0);
  });

  test('size and length return correct number of plugins', async () => {
    expect(plugins.size).toBe(0);
    expect(plugins.length).toBe(0);

    expect((await testServer.fetch({ type: 'plugins_size', src: testServer.name, dst: 'plugins' })).result.size).toBe(0);
    expect((await testServer.fetch({ type: 'plugins_length', src: testServer.name, dst: 'plugins' })).result.length).toBe(0);
  });

  test('install tgz message handler sets tarballPath on an existing plugin', async () => {
    // Seed an existing, already-loaded plugin so the .tgz install path resolves it (covers the plugin-found branch)
    plugins.set({
      name: 'matterbridge-mock1',
      path: './packages/core/src/mock/plugin1/package.json',
      enabled: true,
      type: 'Unknown' as any,
      version: '1.0.0',
      configurationVersion: 1,
      description: 'To update',
      author: 'To update',
      homepage: 'https://example.com',
      private: true,
    });
    const plugin = plugins.get('matterbridge-mock1');
    expect(plugin).toBeDefined();
    if (!plugin) return;
    plugin.loaded = true; // avoid triggering a real load() on the install path

    await (plugins as any).msgHandler({
      id: 123456,
      timestamp: Date.now(),
      type: 'manager_spawn_response',
      src: 'manager',
      dst: 'plugins',
      result: { success: true, packageCommand: 'install', packageName: 'matterbridge-mock1-1.0.0.tgz' },
    } as any);
    expect(plugin.tarballPath).toBe('matterbridge-mock1-1.0.0.tgz');

    plugins.clear();
  });

  test('set and get return plugin', async () => {
    plugins.set({
      name: 'matterbridge-mock1',
      path: './packages/core/src/mock/plugin1/package.json',
      enabled: true,
      type: 'Unknown' as any,
      version: '1.0.0',
      configurationVersion: 1,
      description: 'To update',
      author: 'To update',
      homepage: 'https://example.com',
      private: true,
    });
    plugins.set({
      name: 'matterbridge-mock2',
      path: './packages/core/src/mock/plugin2/package.json',
      enabled: true,
      type: 'Unknown' as any,
      version: '1.0.0',
      configurationVersion: 1,
      description: 'To update',
      author: 'To update',
      homepage: 'https://example.com',
      private: true,
    });
    plugins.set({
      name: 'matterbridge-mock3',
      path: './packages/core/src/mock/plugin3/package.json',
      enabled: true,
      type: 'Unknown' as any,
      version: '1.0.0',
      configurationVersion: 1,
      description: 'To update',
      author: 'To update',
      homepage: 'https://example.com',
      private: true,
    });
    expect(plugins.size).toBe(3);
    expect(plugins.length).toBe(3);
    expect(plugins.array() as unknown).toEqual([
      {
        author: 'To update',
        configurationVersion: 1,
        description: 'To update',
        enabled: true,
        homepage: 'https://example.com',
        name: 'matterbridge-mock1',
        path: './packages/core/src/mock/plugin1/package.json',
        private: true,
        type: 'Unknown',
        version: '1.0.0',
      },
      {
        author: 'To update',
        configurationVersion: 1,
        description: 'To update',
        enabled: true,
        homepage: 'https://example.com',
        name: 'matterbridge-mock2',
        path: './packages/core/src/mock/plugin2/package.json',
        private: true,
        type: 'Unknown',
        version: '1.0.0',
      },
      {
        author: 'To update',
        configurationVersion: 1,
        description: 'To update',
        enabled: true,
        homepage: 'https://example.com',
        name: 'matterbridge-mock3',
        path: './packages/core/src/mock/plugin3/package.json',
        private: true,
        type: 'Unknown',
        version: '1.0.0',
      },
    ]);
    expect(plugins.storagePluginArray() as unknown).toEqual([
      {
        author: 'To update',
        configurationVersion: 1,
        description: 'To update',
        enabled: true,
        name: 'matterbridge-mock1',
        path: './packages/core/src/mock/plugin1/package.json',
        private: true,
        type: 'Unknown',
        version: '1.0.0',
      },
      {
        author: 'To update',
        configurationVersion: 1,
        description: 'To update',
        enabled: true,
        name: 'matterbridge-mock2',
        path: './packages/core/src/mock/plugin2/package.json',
        private: true,
        type: 'Unknown',
        version: '1.0.0',
      },
      {
        author: 'To update',
        configurationVersion: 1,
        description: 'To update',
        enabled: true,
        name: 'matterbridge-mock3',
        path: './packages/core/src/mock/plugin3/package.json',
        private: true,
        type: 'Unknown',
        version: '1.0.0',
      },
    ]);
    expect(plugins.apiPluginArray() as unknown).toEqual([
      {
        author: 'To update',
        configurationVersion: 1,
        description: 'To update',
        enabled: true,
        homepage: 'https://example.com',
        name: 'matterbridge-mock1',
        path: './packages/core/src/mock/plugin1/package.json',
        type: 'Unknown',
        version: '1.0.0',
        private: true,
        hasWhiteList: false,
        hasBlackList: false,
      },
      {
        author: 'To update',
        configurationVersion: 1,
        description: 'To update',
        enabled: true,
        homepage: 'https://example.com',
        name: 'matterbridge-mock2',
        path: './packages/core/src/mock/plugin2/package.json',
        type: 'Unknown',
        version: '1.0.0',
        private: true,
        hasWhiteList: false,
        hasBlackList: false,
      },
      {
        author: 'To update',
        configurationVersion: 1,
        description: 'To update',
        enabled: true,
        homepage: 'https://example.com',
        name: 'matterbridge-mock3',
        path: './packages/core/src/mock/plugin3/package.json',
        type: 'Unknown',
        version: '1.0.0',
        private: true,
        hasWhiteList: false,
        hasBlackList: false,
      },
    ]);

    expect((await testServer.fetch({ type: 'plugins_get', src: testServer.name, dst: 'plugins', params: { name: 'matterbridge-mock1' } })).result.plugin).toBeDefined();
    expect((await testServer.fetch({ type: 'plugins_get', src: testServer.name, dst: 'plugins', params: { name: 'matterbridge-unknown' } })).result.plugin).toBeUndefined();
    expect((await testServer.fetch({ type: 'plugins_storagepluginarray', src: testServer.name, dst: 'plugins' })).result.plugins).toHaveLength(3);
    expect((await testServer.fetch({ type: 'plugins_apipluginarray', src: testServer.name, dst: 'plugins' })).result.plugins).toHaveLength(3);
    const mockPlugin4 = {
      name: 'matterbridge-mock4',
      path: './packages/core/src/mock/plugin4/package.json',
      enabled: true,
      type: 'Unknown' as any,
      version: '1.0.0',
      configurationVersion: 1,
      description: 'To update',
      author: 'To update',
      homepage: 'https://example.com',
      private: true,
    };
    await expect(testServer.fetch({ type: 'plugins_set', src: testServer.name, dst: 'plugins', params: { plugin: { name: mockPlugin4.name, started: true } } })).rejects.toThrow(
      `Plugin ${mockPlugin4.name} not found`,
    );
    plugins.set(mockPlugin4);
    const status = { name: mockPlugin4.name, loaded: true, started: true, configured: false, registeredDevices: 3 };
    expect((await testServer.fetch({ type: 'plugins_set', src: testServer.name, dst: 'plugins', params: { plugin: status } })).result.plugin).toEqual({
      ...mockPlugin4,
      ...status,
      hasWhiteList: false,
      hasBlackList: false,
    });
    expect((await testServer.fetch({ type: 'plugins_get', src: testServer.name, dst: 'plugins', params: { name: mockPlugin4.name } })).result.plugin).toEqual({
      ...mockPlugin4,
      ...status,
      hasWhiteList: false,
      hasBlackList: false,
    });
    // @ts-expect-error accessing private member
    plugins._plugins.delete('matterbridge-mock4');
  });

  test('getschema, setschema and saveconfigfromjson message handlers', async () => {
    plugins.set({
      name: 'matterbridge-mockschema',
      path: './packages/core/src/mock/plugin1/package.json',
      enabled: true,
      type: 'Unknown' as any,
      version: '1.0.0',
      configurationVersion: 1,
      description: 'To update',
      author: 'To update',
      homepage: 'https://example.com',
      private: true,
    });
    const plugin = plugins.get('matterbridge-mockschema');
    expect(plugin).toBeDefined();
    if (!plugin) return;

    // plugins_getschema: found returns the (currently undefined) schemaJson, not found returns undefined
    expect(
      (await testServer.fetch({ type: 'plugins_getschema', src: testServer.name, dst: 'plugins', params: { name: 'matterbridge-mockschema' } })).result.schema,
    ).toBeUndefined();
    expect((await testServer.fetch({ type: 'plugins_getschema', src: testServer.name, dst: 'plugins', params: { name: 'matterbridge-unknown' } })).result.schema).toBeUndefined();

    // plugins_setschema: found stores the schema and returns success, not found rejects
    const schema = plugins.getDefaultSchema(plugin);
    expect((await testServer.fetch({ type: 'plugins_setschema', src: testServer.name, dst: 'plugins', params: { name: 'matterbridge-mockschema', schema } })).result.success).toBe(
      true,
    );
    expect((await testServer.fetch({ type: 'plugins_getschema', src: testServer.name, dst: 'plugins', params: { name: 'matterbridge-mockschema' } })).result.schema).toEqual(
      schema,
    );
    await expect(testServer.fetch({ type: 'plugins_setschema', src: testServer.name, dst: 'plugins', params: { name: 'matterbridge-unknown', schema } })).rejects.toThrow();

    // plugins_getconfig: found returns the (currently undefined) configJson, not found returns undefined
    expect(
      (await testServer.fetch({ type: 'plugins_getconfig', src: testServer.name, dst: 'plugins', params: { name: 'matterbridge-mockschema' } })).result.config,
    ).toBeUndefined();
    expect((await testServer.fetch({ type: 'plugins_getconfig', src: testServer.name, dst: 'plugins', params: { name: 'matterbridge-unknown' } })).result.config).toBeUndefined();

    // plugins_setconfig: found stores the config and returns success, not found rejects
    const setConfig = { name: 'matterbridge-mockschema', type: 'Unknown', version: '1.0.0' } as unknown as PlatformConfig;
    expect(
      (await testServer.fetch({ type: 'plugins_setconfig', src: testServer.name, dst: 'plugins', params: { name: 'matterbridge-mockschema', config: setConfig } })).result.success,
    ).toBe(true);
    expect((await testServer.fetch({ type: 'plugins_getconfig', src: testServer.name, dst: 'plugins', params: { name: 'matterbridge-mockschema' } })).result.config).toEqual(
      setConfig,
    );
    await expect(
      testServer.fetch({ type: 'plugins_setconfig', src: testServer.name, dst: 'plugins', params: { name: 'matterbridge-unknown', config: setConfig } }),
    ).rejects.toThrow();

    // plugins_saveconfigfromjson: found returns success, not found rejects
    const config = { name: 'matterbridge-mockschema', type: 'Unknown', version: '1.0.0' } as unknown as PlatformConfig;
    expect(
      (
        await testServer.fetch({
          type: 'plugins_saveconfigfromjson',
          src: testServer.name,
          dst: 'plugins',
          params: { name: 'matterbridge-mockschema', config, restartRequired: false },
        })
      ).result.success,
    ).toBe(true);
    await expect(
      testServer.fetch({ type: 'plugins_saveconfigfromjson', src: testServer.name, dst: 'plugins', params: { name: 'matterbridge-unknown', config, restartRequired: false } }),
    ).rejects.toThrow();

    // Cleanup to keep the plugin count unchanged for the following multi-step tests
    // @ts-expect-error accessing private member
    plugins._plugins.delete('matterbridge-mockschema');
    expect(plugins.length).toBe(3);
  });

  test('toApiPlugin includes matter data when the plugin has a server node', () => {
    plugins.set({
      name: 'matterbridge-mockmatter',
      path: './packages/core/src/mock/plugin1/package.json',
      enabled: true,
      type: 'Unknown' as any,
      version: '1.0.0',
      configurationVersion: 1,
      description: 'To update',
      author: 'To update',
      homepage: 'https://example.com',
      private: true,
    });
    const plugin = plugins.get('matterbridge-mockmatter');
    expect(plugin).toBeDefined();
    if (!plugin) return;
    // Minimal structural server node so getServerNodeData can read its state (covers the truthy ternary branch)
    plugin.serverNode = {
      id: 'mockmatter',
      lifecycle: { isOnline: false },
      state: {
        commissioning: { commissioned: false, pairingCodes: { qrPairingCode: '', manualPairingCode: '' }, fabrics: {} },
        administratorCommissioning: { windowStatus: 0 },
        sessions: { sessions: {} },
        basicInformation: { serialNumber: '' },
      },
    } as unknown as Plugin['serverNode'];

    const apiPlugin = plugins.apiPluginArray().find((p) => p.name === 'matterbridge-mockmatter');
    expect(apiPlugin?.matter).toBeDefined();
    expect(apiPlugin?.matter?.id).toBe('mockmatter');

    // @ts-expect-error accessing private member
    plugins._plugins.delete('matterbridge-mockmatter');
    expect(plugins.length).toBe(3);
  });

  test('toApiPlugin should keep the stored matter data when the plugin has no server node', () => {
    plugins.set({
      name: 'matterbridge-mockmatter',
      path: './packages/core/src/mock/plugin1/package.json',
      enabled: true,
      type: 'Unknown' as any,
      version: '1.0.0',
      configurationVersion: 1,
      description: 'To update',
      author: 'To update',
      homepage: 'https://example.com',
      private: true,
    });
    const plugin = plugins.get('matterbridge-mockmatter');
    expect(plugin).toBeDefined();
    if (!plugin) return;
    expect(plugins.apiPluginArray().find((p) => p.name === 'matterbridge-mockmatter')?.matter).toBeUndefined();
    // The matter data sent by the MatterNode thread of the plugin in childbridge mode
    const matter = { id: 'mockmatter', online: true } as unknown as Plugin['matter'];
    plugin.matter = matter;
    expect(plugins.apiPluginArray().find((p) => p.name === 'matterbridge-mockmatter')?.matter).toBe(matter);

    // @ts-expect-error accessing private member
    plugins._plugins.delete('matterbridge-mockmatter');
    expect(plugins.length).toBe(3);
  });

  test('save and load from storage', async () => {
    expect(await plugins.saveToStorage()).toBe(3);
    expect(await plugins.loadFromStorage()).toHaveLength(3);
  });

  test('has returns true if plugin exists', async () => {
    expect(plugins.has('testPlugin')).toBe(false);
    expect(plugins.has('matterbridge-mock1')).toBe(true);
    expect(plugins.has('matterbridge-mock2')).toBe(true);
    expect(plugins.has('matterbridge-mock3')).toBe(true);

    expect((await testServer.fetch({ type: 'plugins_has', src: testServer.name, dst: 'plugins', params: { name: 'matterbridge-mock1' } })).result.has).toBe(true);
    expect((await testServer.fetch({ type: 'plugins_has', src: testServer.name, dst: 'plugins', params: { name: 'matterbridge-unknown' } })).result.has).toBe(false);
  });

  test('array returns array of plugins', () => {
    const arr = plugins.array();
    expect(arr).toBeInstanceOf(Array);
    expect(arr).toHaveLength(3);
  });

  test('storagePluginArray returns array of storage plugins', () => {
    const arr = plugins.storagePluginArray();
    expect(arr).toBeInstanceOf(Array);
    expect(arr).toHaveLength(3);
  });

  test('apiPluginArray returns array of API plugins', () => {
    const arr = plugins.apiPluginArray();
    expect(arr).toBeInstanceOf(Array);
    expect(arr).toHaveLength(3);
  });

  test('Symbol.iterator allows for iteration over plugins', () => {
    let count = 0;
    for (const plugin of plugins) {
      expect(plugin.name).toBeDefined();
      expect(plugin.path).toBeDefined();
      expect(plugin.type).toBeDefined();
      expect(plugin.type as unknown).toBe('Unknown');
      expect(plugin.version).toBeDefined();
      expect(plugin.version).toBe('1.0.0');
      expect(plugin.description).toBeDefined();
      expect(plugin.description).toBe('To update');
      expect(plugin.author).toBeDefined();
      expect(plugin.author).toBe('To update');
      count++;
    }
    expect(count).toBe(3);
  });

  test('async forEach allows for iteration over plugins', async () => {
    let count = 0;
    await plugins.forEach(async (plugin: Plugin) => {
      expect(plugin.name).toBeDefined();
      expect(plugin.path).toBeDefined();
      expect(plugin.type).toBeDefined();
      expect(plugin.type as unknown).toBe('Unknown');
      expect(plugin.version).toBeDefined();
      expect(plugin.version).toBe('1.0.0');
      expect(plugin.description).toBeDefined();
      expect(plugin.description).toBe('To update');
      expect(plugin.author).toBeDefined();
      expect(plugin.author).toBe('To update');
      count++;
    });
    expect(count).toBe(3);
  });

  test('async forEach to not throw', async () => {
    let count = 0;
    await plugins.forEach(async (plugin: Plugin) => {
      count++;
      throw new Error('Test error');
    });
    expect(count).toBe(3);
    expect((plugins as any).log.log).toHaveBeenCalledTimes(3);
  });

  test('resolve plugin', async () => {
    expect(await plugins.resolve('./packages/core/src/mock/plugin1')).not.toBeNull();
    expect(await plugins.resolve('./packages/core/src/mock/plugin2')).not.toBeNull();
    expect(await plugins.resolve('./packages/core/src/mock/plugin3')).not.toBeNull();
  });

  test('resolve plugin should fail', async () => {
    const result = await plugins.resolve('xyz');
    expect(result).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining(`Resolving plugin path ${plg}${path.resolve('xyz', 'package.json')}${db}`));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining(`Package.json not found at ${plg}${path.resolve('xyz', 'package.json')}${db}`));
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.DEBUG,
      expect.stringContaining(`Trying at ${plg}${path.join(matterbridge.globalModulesDirectory, 'xyz', 'package.json')}${db}`),
    );
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.DEBUG,
      expect.stringContaining(`Package.json not found at ${plg}${path.join(matterbridge.globalModulesDirectory, 'xyz', 'package.json')}${db}`),
    );
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.DEBUG,
      expect.stringContaining(`Trying at ${plg}${path.join(matterbridge.matterbridgePluginDirectory, 'xyz', 'package.json')}${db}`),
    );
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Failed to resolve plugin path'));
  });

  test('resolve plugin should log errors', async () => {
    const packageFilePath = path.join('.', 'packages', 'core', 'src', 'mock', 'plugintest', 'package.json');
    await fs.writeFile(packageFilePath, JSON.stringify({ notname: 'test', type: 'module', main: 'index.js' }, null, 2), 'utf8');
    let result = await plugins.resolve('./packages/core/src/mock/plugintest');
    expect(result).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Package.json name not found'));

    loggerLogSpy.mockClear();
    await fs.writeFile(packageFilePath, JSON.stringify({ name: 'test', type: 'notmodule', main: 'index.js' }, null, 2), 'utf8');
    result = await plugins.resolve('./packages/core/src/mock/plugintest');
    expect(result).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('is not a module'));

    loggerLogSpy.mockClear();
    await fs.writeFile(packageFilePath, JSON.stringify({ name: 'test', type: 'module', notmain: 'index.js' }, null, 2), 'utf8');
    result = await plugins.resolve('./packages/core/src/mock/plugintest');
    expect(result).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('has no main entrypoint'));

    loggerLogSpy.mockClear();
    await fs.writeFile(packageFilePath, JSON.stringify({ name: 'test', type: 'module', main: 'index.js', dependencies: { matterbridge: '1.0.0' } }, null, 2), 'utf8');
    result = await plugins.resolve('./packages/core/src/mock/plugintest');
    expect(result).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Found matterbridge package in the plugin dependencies.'));

    loggerLogSpy.mockClear();
    await fs.writeFile(packageFilePath, JSON.stringify({ name: 'test', type: 'module', main: 'index.js', devDependencies: { matterbridge: '1.0.0' } }, null, 2), 'utf8');
    result = await plugins.resolve('./packages/core/src/mock/plugintest');
    expect(result).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Found matterbridge package in the plugin devDependencies.'));

    loggerLogSpy.mockClear();
    await fs.writeFile(packageFilePath, JSON.stringify({ name: 'test', type: 'module', main: 'index.js', peerDependencies: { matterbridge: '1.0.0' } }, null, 2), 'utf8');
    result = await plugins.resolve('./packages/core/src/mock/plugintest');
    expect(result).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Found matterbridge package in the plugin peerDependencies.'));

    loggerLogSpy.mockClear();
    await fs.writeFile(packageFilePath, JSON.stringify({ name: 'test', type: 'module', main: 'index.js', dependencies: { '@project-chip': '1.0.0' } }, null, 2), 'utf8');
    result = await plugins.resolve('./packages/core/src/mock/plugintest');
    expect(result).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Found invalid packages'));

    loggerLogSpy.mockClear();
    await fs.writeFile(packageFilePath, JSON.stringify({ name: 'test', type: 'module', main: 'index.js', devDependencies: { '@project-chip': '1.0.0' } }, null, 2), 'utf8');
    result = await plugins.resolve('./packages/core/src/mock/plugintest');
    expect(result).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Found invalid packages'));

    loggerLogSpy.mockClear();
    await fs.writeFile(packageFilePath, JSON.stringify({ name: 'test', type: 'module', main: 'index.js', peerDependencies: { '@project-chip': '1.0.0' } }, null, 2), 'utf8');
    result = await plugins.resolve('./packages/core/src/mock/plugintest');
    expect(result).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Found invalid packages'));

    loggerLogSpy.mockClear();
    await fs.writeFile(packageFilePath, JSON.stringify({ name: 'test', type: 'module', main: 'index.js', dependencies: { '@matter': '1.0.0' } }, null, 2), 'utf8');
    result = await plugins.resolve('./packages/core/src/mock/plugintest');
    expect(result).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Found invalid packages'));

    loggerLogSpy.mockClear();
    await fs.writeFile(packageFilePath, JSON.stringify({ name: 'test', type: 'module', main: 'index.js', devDependencies: { '@matter': '1.0.0' } }, null, 2), 'utf8');
    result = await plugins.resolve('./packages/core/src/mock/plugintest');
    expect(result).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Found invalid packages'));

    loggerLogSpy.mockClear();
    await fs.writeFile(packageFilePath, JSON.stringify({ name: 'test', type: 'module', main: 'index.js', peerDependencies: { '@matter': '1.0.0' } }, null, 2), 'utf8');
    result = await plugins.resolve('./packages/core/src/mock/plugintest');
    expect(result).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Found invalid packages'));

    loggerLogSpy.mockClear();
    await fs.writeFile(packageFilePath, JSON.stringify({ name: 'test', type: 'module', main: 'index.js' }, null, 2), 'utf8');
    result = await plugins.resolve('./packages/core/src/mock/plugintest');
    expect(result).not.toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Resolved plugin path'));
  });

  test('install uninstall plugin', () => {
    plugins.install('matterbridge-websocket');
    plugins.uninstall('matterbridge-websocket');
    expect(plugins.length).toBe(3);
    matterbridge.restartMode = 'none';
  });

  test('install and uninstall plugins with Bun commands when running on Bun', () => {
    const originalVersions = process.versions;
    Object.defineProperty(process, 'versions', { configurable: true, value: { ...originalVersions, bun: '1.2.3' } });

    try {
      plugins.install('matterbridge-bun-test');
      expect(requestBroadcastServerSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          params: {
            name: 'SpawnCommand',
            workerData: {
              threadName: 'SpawnCommand',
              command: 'bun',
              args: ['install', '-g', 'matterbridge-bun-test', '--omit=dev'],
              packageCommand: 'install',
              packageName: 'matterbridge-bun-test',
            },
          },
        }),
      );

      plugins.uninstall('matterbridge-bun-test');
      expect(requestBroadcastServerSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          params: {
            name: 'SpawnCommand',
            workerData: {
              threadName: 'SpawnCommand',
              command: 'bun',
              args: ['uninstall', '-g', 'matterbridge-bun-test'],
              packageCommand: 'uninstall',
              packageName: 'matterbridge-bun-test',
            },
          },
        }),
      );
    } finally {
      Object.defineProperty(process, 'versions', { configurable: true, value: originalVersions });
    }
  });

  test('parse plugin', async () => {
    expect(plugins.length).toBe(3);
    const packageFilePath = path.join('.', 'packages', 'core', 'src', 'mock', 'plugintest', 'package.json');
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({ name: 'test', type: 'module', main: 'index.js', version: '1.0.0', description: 'To update', author: 'To update' }),
      'utf8',
    );
    (plugins as any)._plugins.set('matterbridge-test', {
      name: 'matterbridge-test',
      path: './packages/core/src/mock/plugintest/package.json',
      type: 'Any',
      main: 'index.js',
      version: '1.0.0',
      description: 'To update',
      author: 'To update',
    });
    const plugin = plugins.get('matterbridge-test');
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;

    loggerLogSpy.mockClear();
    expect(await plugins.parse('matterbridge-test')).not.toBeNull();
    expect(await plugins.parse('matterbridge-unknown')).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Plugin ${plg}matterbridge-unknown${er} not found`);

    loggerLogSpy.mockClear();
    expect(await plugins.parse(plugin)).not.toBeNull();
    expect(loggerLogSpy).not.toHaveBeenCalledWith(LogLevel.ERROR, expect.anything());

    loggerLogSpy.mockClear();
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({ name: 'test', type: 'module', main: 'index.js', version: '1.0.0', description: 'To update', author: 'To update' }),
      'utf8',
    );
    expect(await plugins.parse(plugin)).not.toBeNull();
    expect(loggerLogSpy).not.toHaveBeenCalledWith(LogLevel.WARN, expect.anything());
    expect(loggerLogSpy).not.toHaveBeenCalledWith(LogLevel.ERROR, expect.anything());

    loggerLogSpy.mockClear();
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({ notname: 'test', type: 'module', main: 'index.js', version: '1.0.0', description: 'To update', author: 'To update' }),
      'utf8',
    );
    expect(await plugins.parse(plugin)).not.toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.WARN, expect.stringContaining('has no name in package.json'));
    expect(plugin.name).toBe('Unknown name');

    loggerLogSpy.mockClear();
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({ name: 'test', type: 'module', main: 'index.js', notversion: '1.0.0', description: 'To update', author: 'To update' }),
      'utf8',
    );
    expect(await plugins.parse(plugin)).not.toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.WARN, expect.stringContaining('has no version in package.json'));
    expect(plugin.version).toBe('1.0.0');

    loggerLogSpy.mockClear();
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({ name: 'test', type: 'module', main: 'index.js', version: '1.0.0', notdescription: 'To update', author: 'To update' }),
      'utf8',
    );
    expect(await plugins.parse(plugin)).not.toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.WARN, expect.stringContaining('has no description in package.json'));
    expect(plugin.description).toBe('Unknown description');

    loggerLogSpy.mockClear();
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({ name: 'test', type: 'module', main: 'index.js', version: '1.0.0', description: 'To update', notauthor: 'To update', homepage: 'https://example.com' }),
      'utf8',
    );
    expect(await plugins.parse(plugin)).not.toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.WARN, expect.stringContaining('has no author in package.json'));
    expect(plugin.author).toBe('Unknown author');

    loggerLogSpy.mockClear();
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({ name: 'test', nottype: 'module', main: 'index.js', version: '1.0.0', description: 'To update', author: 'To update' }),
      'utf8',
    );
    expect(await plugins.parse(plugin)).not.toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('is not a module'));

    loggerLogSpy.mockClear();
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({ name: 'test', type: 'notmodule', main: 'index.js', version: '1.0.0', description: 'To update', author: 'To update' }),
      'utf8',
    );
    expect(await plugins.parse(plugin)).not.toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('is not a module'));

    loggerLogSpy.mockClear();
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({ name: 'test', type: 'module', notmain: 'index.js', version: '1.0.0', description: 'To update', author: 'To update' }),
      'utf8',
    );
    expect(await plugins.parse(plugin)).not.toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('has no main entrypoint in package.json'));

    loggerLogSpy.mockClear();
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({ name: 'test', type: 'module', main: 'index.js', version: '1.0.0', description: 'To update', author: 'To update' }),
      'utf8',
    );
    plugin.type = undefined as any;
    expect(await plugins.parse(plugin)).not.toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.WARN, expect.stringContaining('has no type'));
    plugin.type = 'Any' as any;

    loggerLogSpy.mockClear();
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({ dependencies: { matterbridge: '1.0.0' }, name: 'test', type: 'module', main: 'index.js', version: '1.0.0', description: 'To update', author: 'To update' }),
      'utf8',
    );
    expect(await plugins.parse(plugin)).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Found matterbridge package'));

    loggerLogSpy.mockClear();
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({
        devDependencies: { matterbridge: '1.0.0' },
        name: 'test',
        type: 'module',
        main: 'index.js',
        version: '1.0.0',
        description: 'To update',
        author: 'To update',
      }),
      'utf8',
    );
    expect(await plugins.parse(plugin)).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Found matterbridge package'));

    loggerLogSpy.mockClear();
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({
        peerDependencies: { matterbridge: '1.0.0' },
        name: 'test',
        type: 'module',
        main: 'index.js',
        version: '1.0.0',
        description: 'To update',
        author: 'To update',
      }),
      'utf8',
    );
    expect(await plugins.parse(plugin)).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Found matterbridge package'));

    loggerLogSpy.mockClear();
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({
        dependencies: { '@project-chip': '1.0.0' },
        name: 'test',
        type: 'module',
        main: 'index.js',
        version: '1.0.0',
        description: 'To update',
        author: 'To update',
      }),
      'utf8',
    );
    expect(await plugins.parse(plugin)).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Found invalid packages'));

    loggerLogSpy.mockClear();
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({
        devDependencies: { '@project-chip': '1.0.0' },
        name: 'test',
        type: 'module',
        main: 'index.js',
        version: '1.0.0',
        description: 'To update',
        author: 'To update',
      }),
      'utf8',
    );
    expect(await plugins.parse(plugin)).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Found invalid packages'));

    loggerLogSpy.mockClear();
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({
        peerDependencies: { '@project-chip': '1.0.0' },
        name: 'test',
        type: 'module',
        main: 'index.js',
        version: '1.0.0',
        description: 'To update',
        author: 'To update',
      }),
      'utf8',
    );
    expect(await plugins.parse(plugin)).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Found invalid packages'));

    loggerLogSpy.mockClear();
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({ dependencies: { '@matter': '1.0.0' }, name: 'test', type: 'module', main: 'index.js', version: '1.0.0', description: 'To update', author: 'To update' }),
      'utf8',
    );
    expect(await plugins.parse(plugin)).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Found invalid packages'));

    loggerLogSpy.mockClear();
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({ devDependencies: { '@matter': '1.0.0' }, name: 'test', type: 'module', main: 'index.js', version: '1.0.0', description: 'To update', author: 'To update' }),
      'utf8',
    );
    expect(await plugins.parse(plugin)).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Found invalid packages'));

    loggerLogSpy.mockClear();
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({ peerDependencies: { '@matter': '1.0.0' }, name: 'test', type: 'module', main: 'index.js', version: '1.0.0', description: 'To update', author: 'To update' }),
      'utf8',
    );
    expect(await plugins.parse(plugin)).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Found invalid packages'));

    // frontendPath is set when apps/frontend/build/index.html exists
    /*
    loggerLogSpy.mockClear();
    const frontendIndexPath = path.join(plugin.path.replace('package.json', ''), 'apps', 'frontend', 'build', 'index.html');
    await fs.mkdir(path.dirname(frontendIndexPath), { recursive: true });
    await fs.writeFile(frontendIndexPath, '<html></html>', 'utf8');
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({ name: 'test', type: 'module', main: 'index.js', version: '1.0.0', description: 'To update', author: 'To update' }),
      'utf8',
    );
    plugin.frontendPath = undefined;
    expect(await plugins.parse(plugin)).not.toBeNull();
    expect(plugin.frontendPath).toBe(frontendIndexPath);
    await fs.rm(path.join(plugin.path.replace('package.json', ''), 'apps'), { recursive: true, force: true });
    plugin.frontendPath = undefined;
    expect(await plugins.parse(plugin)).not.toBeNull();
    expect(plugin.frontendPath).toBeUndefined();
    */

    loggerLogSpy.mockClear();
    await fs.writeFile(
      packageFilePath,
      JSON.stringify({ name: 'test', type: 'module', main: 'index.js', version: '1.0.0', description: 'To update', author: 'To update' }, null, 2) + '\n',
      'utf8',
    );
    loggerLogSpy.mockImplementationOnce((level: string, message: string, ...parameters: any[]) => {
      throw new Error('Test error');
    });
    expect(await plugins.parse(plugin)).toBeNull();
    expect(plugin.error).toBe(true);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining('Failed to parse package.json of plugin'));
    plugin.error = false;

    (plugins as any)._plugins.delete('matterbridge-test');
  });

  test('parse plugin resolves missing package paths from global and Matterbridge plugin directories', async () => {
    const fallbackDirectories: string[] = [];
    const pluginNames = ['matterbridge-global-path', 'matterbridge-local-path'];

    try {
      fallbackDirectories.push(matterbridge.globalModulesDirectory, matterbridge.matterbridgePluginDirectory);
      const globalPackagePath = path.join(matterbridge.globalModulesDirectory, pluginNames[0], 'package.json');
      const localPackagePath = path.join(matterbridge.matterbridgePluginDirectory, pluginNames[1], 'package.json');
      const packagePaths = [globalPackagePath, localPackagePath];

      await Promise.all(
        packagePaths.map(async (packagePath, index) => {
          await fs.mkdir(path.dirname(packagePath), { recursive: true });
          await fs.writeFile(
            packagePath,
            JSON.stringify({ name: pluginNames[index], type: 'module', main: 'index.js', version: '1.0.0', description: 'Test plugin', author: 'Test author' }),
            'utf8',
          );
        }),
      );

      const pluginsToParse: Plugin[] = pluginNames.map((name) => ({
        name,
        path: path.join('.cache', 'missing', name, 'package.json'),
        type: 'AnyPlatform',
        version: '1.0.0',
        configurationVersion: 1,
        description: 'Test plugin',
        author: 'Test author',
        enabled: true,
        private: true,
      }));

      expect(await plugins.parse(pluginsToParse[0])).not.toBeNull();
      expect(pluginsToParse[0].path).toBe(globalPackagePath);
      expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('in global npm modules directory'));

      expect(await plugins.parse(pluginsToParse[1])).not.toBeNull();
      expect(pluginsToParse[1].path).toBe(localPackagePath);
      expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('in matterbridge plugin directory'));
    } finally {
      for (const [index, directory] of fallbackDirectories.entries()) {
        await fs.rm(path.join(directory, pluginNames[index]), { recursive: true, force: true });
      }
    }
  });

  test('parse author', () => {
    expect(plugins.getAuthor({})).toBe('Unknown author');
    expect(plugins.getAuthor({ author: undefined } as any)).toBe('Unknown author');
    expect(plugins.getAuthor({ author: 'String name' })).toBe('String name');
    expect(plugins.getAuthor({ author: { name: 'Object name' } })).toBe('Object name');
  });

  test('parse description', () => {
    expect(plugins.getDescription({})).toBe('No description');
    expect(plugins.getDescription({ description: undefined } as any)).toBe('No description');
    expect(plugins.getDescription({ description: 'String description' })).toBe('String description');
  });

  test('parse homepage', () => {
    expect(plugins.getHomepage({})).toBe(undefined);
    expect(plugins.getHomepage({ homepage: undefined } as any)).toBe(undefined);
    expect(plugins.getHomepage({ homepage: 'HomeUrl' })).toBe(undefined);
    expect(plugins.getHomepage({ homepage: 'http://HomeUrl' })).toBe('http://HomeUrl');
    expect(plugins.getHomepage({ homepage: 'git+HomeUrl.git' })).toBe(undefined);
    expect(plugins.getHomepage({ repository: { url: 'https://github.com/Luligu/matterbridge' } })).toBe('https://github.com/Luligu/matterbridge');
    expect(plugins.getHomepage({ repository: { url: 'git+https://github.com/Luligu/matterbridge.git' } })).toBe('https://github.com/Luligu/matterbridge');
  });

  test('parse help', () => {
    expect(plugins.getHelp({})).toBe(undefined);
    expect(plugins.getHelp({ help: 'HelpUrl' })).toBe(undefined);
    expect(plugins.getHelp({ help: 'http://HelpUrl' })).toBe('http://HelpUrl');
    expect(plugins.getHelp({ help: 'https://github.com/Luligu/matterbridge.git' })).toBe('https://github.com/Luligu/matterbridge.git');
    expect(plugins.getHelp({ homepage: 'https://github.com/Luligu/matterbridge' })).toBe('https://github.com/Luligu/matterbridge');
    expect(plugins.getHelp({ homepage: 'git+https://github.com/Luligu/matterbridge.git' })).toBe('https://github.com/Luligu/matterbridge');
    expect(plugins.getHelp({ repository: { url: 'https://github.com/Luligu/matterbridge' } })).toBe('https://github.com/Luligu/matterbridge/blob/main/README.md');
    expect(plugins.getHelp({ repository: { url: 'git+https://github.com/Luligu/matterbridge.git' } })).toBe('https://github.com/Luligu/matterbridge/blob/main/README.md');
  });

  test('parse changelog', () => {
    expect(plugins.getChangelog({})).toBe(undefined);
    expect(plugins.getChangelog({ changelog: 'ChangelogUrl' })).toBe(undefined);
    expect(plugins.getChangelog({ changelog: 'http://ChangelogUrl' })).toBe('http://ChangelogUrl');
    expect(plugins.getChangelog({ changelog: 'https://github.com/Luligu/matterbridge.git' })).toBe('https://github.com/Luligu/matterbridge.git');
    expect(plugins.getChangelog({ homepage: 'https://github.com/Luligu/matterbridge' })).toBe('https://github.com/Luligu/matterbridge');
    expect(plugins.getChangelog({ homepage: 'git+https://github.com/Luligu/matterbridge.git' })).toBe('https://github.com/Luligu/matterbridge');
    expect(plugins.getChangelog({ repository: { url: 'https://github.com/Luligu/matterbridge' } })).toBe('https://github.com/Luligu/matterbridge/blob/main/CHANGELOG.md');
    expect(plugins.getChangelog({ repository: { url: 'git+https://github.com/Luligu/matterbridge.git' } })).toBe('https://github.com/Luligu/matterbridge/blob/main/CHANGELOG.md');
  });

  test('parse funding', () => {
    expect(plugins.getFunding({})).toBe(undefined);
    expect(plugins.getFunding({ funding: 'FundingUrl' })).toBe(undefined);
    expect(plugins.getFunding({ funding: 'https://www.buymeacoffee.com/luligugithub' })).toBe('https://www.buymeacoffee.com/luligugithub');
    expect(plugins.getFunding({ funding: { type: 'whatever', url: 'https://www.buymeacoffee.com/luligugithub' } })).toBe('https://www.buymeacoffee.com/luligugithub');
    expect(plugins.getFunding({ funding: { url: 'https://www.buymeacoffee.com/luligugithub' } })).toBe('https://www.buymeacoffee.com/luligugithub');
    expect(plugins.getFunding({ funding: ['https://www.buymeacoffee.com/luligugithub'] })).toBe('https://www.buymeacoffee.com/luligugithub');
    expect(plugins.getFunding({ funding: [{ url: 'https://www.buymeacoffee.com/luligugithub' }] })).toBe('https://www.buymeacoffee.com/luligugithub');
    expect(plugins.getFunding({ funding: ['FundingUrl'] })).toBe(undefined);
    expect(plugins.getFunding({ funding: [{ url: 'FundingUrl' }] })).toBe(undefined);
    expect(plugins.getFunding({ funding: { type: 'whatever' } })).toBe(undefined);
  });

  test('parse registered plugin', async () => {
    let count = 0;
    for (const plugin of plugins) {
      expect(await plugins.parse(plugin)).not.toBeNull();
      expect(plugin.name).toBeDefined();
      expect(plugin.path).toBeDefined();
      expect(plugin.type).toBeDefined();
      expect(plugin.type as unknown).toBe('Unknown');
      expect(plugin.version).toBeDefined();
      expect(plugin.version).not.toBe('1.0.0');
      expect(plugin.description).toBeDefined();
      expect(plugin.description).not.toBe('To update');
      expect(plugin.author).toBeDefined();
      expect(plugin.author).not.toBe('To update');
      count++;
    }
    expect(count).toBe(3);
  });

  test('enable plugin', async () => {
    expect(await plugins.enable(undefined as unknown as string)).toBeNull();
    expect(await plugins.enable(null as unknown as string)).toBeNull();
    expect(await plugins.enable('')).toBeNull();
    expect(await plugins.enable('xyz')).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Failed to enable plugin ${plg}xyz${er}: package.json not found`);

    loggerLogSpy.mockClear();
    expect(await plugins.enable('./packages/core/src/mock/plugin1')).not.toBeNull();
    expect((await plugins.enable('./packages/core/src/mock/plugin1'))?.enabled).toBeTruthy();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Enabled plugin ${plg}matterbridge-mock1${nf}`);

    loggerLogSpy.mockClear();
    expect(await plugins.enable('./packages/core/src/mock/plugin2')).not.toBeNull();
    expect((await plugins.enable('./packages/core/src/mock/plugin2'))?.enabled).toBeTruthy();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Enabled plugin ${plg}matterbridge-mock2${nf}`);

    loggerLogSpy.mockClear();
    expect(await plugins.enable('./packages/core/src/mock/plugin3')).not.toBeNull();
    expect((await plugins.enable('./packages/core/src/mock/plugin3'))?.enabled).toBeTruthy();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Enabled plugin ${plg}matterbridge-mock3${nf}`);

    loggerLogSpy.mockClear();
    expect(await plugins.enable('./packages/core/src/mock/plugintest/package.json')).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Failed to enable plugin ${plg}./packages/core/src/mock/plugintest/package.json${er}: plugin not registered`);

    loggerLogSpy.mockClear();
    spyOn(plugins, 'saveToStorage').mockImplementationOnce(() => {
      throw new Error('Test error');
    });
    expect(await plugins.enable('./packages/core/src/mock/plugin3')).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Enabled plugin ${plg}matterbridge-mock3${nf}`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`Failed to parse package.json of plugin`));
  });

  test('disable plugin', async () => {
    expect(await plugins.disable('')).toBeNull();
    expect(await plugins.disable('xyz')).toBeNull();

    expect(await plugins.disable('./packages/core/src/mock/plugin1')).not.toBeNull();
    expect((await plugins.disable('./packages/core/src/mock/plugin1'))?.enabled).toBeFalsy();

    expect(await plugins.disable('./packages/core/src/mock/plugin2')).not.toBeNull();
    expect((await plugins.disable('./packages/core/src/mock/plugin2'))?.enabled).toBeFalsy();

    expect(await plugins.disable('./packages/core/src/mock/plugin3')).not.toBeNull();
    expect((await plugins.disable('./packages/core/src/mock/plugin3'))?.enabled).toBeFalsy();

    loggerLogSpy.mockClear();
    expect(await plugins.disable('./packages/core/src/mock/plugintest/package.json')).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Failed to disable plugin ${plg}./packages/core/src/mock/plugintest/package.json${er}: plugin not registered`);

    loggerLogSpy.mockClear();
    spyOn(plugins, 'saveToStorage').mockImplementationOnce(() => {
      throw new Error('Test error');
    });
    expect(await plugins.disable('./packages/core/src/mock/plugin3')).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Disabled plugin ${plg}matterbridge-mock3${nf}`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`Failed to parse package.json of plugin`));
  });

  test('remove plugin', async () => {
    expect(await plugins.remove('')).toBeNull();
    expect(await plugins.remove('xyz')).toBeNull();

    expect(plugins.length).toBe(3);

    expect(await plugins.remove('./packages/core/src/mock/plugin1')).not.toBeNull();
    expect(plugins.length).toBe(2);

    expect(await plugins.remove('./packages/core/src/mock/plugin2')).not.toBeNull();
    expect(plugins.length).toBe(1);

    expect(await plugins.remove('./packages/core/src/mock/plugin3')).not.toBeNull();
    expect(plugins.length).toBe(0);
    loggerLogSpy.mockClear();

    expect(await plugins.remove('./packages/core/src/mock/plugintest/package.json')).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Failed to remove plugin ${plg}./packages/core/src/mock/plugintest/package.json${er}: plugin not registered`);
    loggerLogSpy.mockClear();

    plugins.set({
      name: 'matterbridge-mock3',
      path: './packages/core/src/mock/plugin3/package.json',
      enabled: true,
      type: 'Unknown' as any,
      version: '1.0.0',
      configurationVersion: 1,
      description: 'To update',
      author: 'To update',
      homepage: 'https://example.com',
      private: true,
    });
    spyOn(plugins, 'saveToStorage').mockImplementationOnce(() => {
      throw new Error('Test error');
    });
    expect(await plugins.remove('./packages/core/src/mock/plugin3')).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Removed plugin ${plg}matterbridge-mock3${nf}`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`Failed to parse package.json of plugin`));

    expect(plugins.length).toBe(0);
  });

  test('add plugin', async () => {
    expect(await plugins.add('')).toBeNull();
    expect(await plugins.add('xyz')).toBeNull();
    expect(plugins.length).toBe(0);
    expect(await plugins.add('./packages/core/src/mock/plugin1')).not.toBeNull();
    expect(await plugins.add('matterbridge-mock1')).toBeNull();
    expect(plugins.length).toBe(1);
    expect(await plugins.add('./packages/core/src/mock/plugin2')).not.toBeNull();
    expect(await plugins.add('matterbridge-mock2')).toBeNull();
    expect(plugins.length).toBe(2);
    expect(await plugins.add('./packages/core/src/mock/plugin3')).not.toBeNull();
    expect(await plugins.add('matterbridge-mock3')).toBeNull();
    expect(plugins.length).toBe(3);

    loggerLogSpy.mockClear();
    expect(await plugins.remove('./packages/core/src/mock/plugin3')).not.toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Removed plugin ${plg}matterbridge-mock3${nf}`);

    loggerLogSpy.mockClear();
    spyOn(plugins, 'saveToStorage').mockImplementationOnce(() => {
      throw new Error('Test error');
    });
    expect(await plugins.add('./packages/core/src/mock/plugin3')).toBeNull();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Added plugin ${plg}matterbridge-mock3${nf}`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`Failed to parse package.json of plugin`));

    expect(plugins.length).toBe(3);
  });

  test('remove plugin with name', async () => {
    (matterbridge as any).registeredPlugins = Array.from((plugins as any)._plugins.values());

    expect(plugins.length).toBe(3);

    expect(await plugins.remove('matterbridge-mock1')).not.toBeNull();
    expect(plugins.length).toBe(2);

    expect(await plugins.remove('matterbridge-mock2')).not.toBeNull();
    expect(plugins.length).toBe(1);

    expect(await plugins.remove('matterbridge-mock3')).not.toBeNull();
    expect(plugins.length).toBe(0);
  });

  test('install matterbridge globally and mocked plugins', async () => {
    await setDebug(false);
    let output;
    try {
      // console.log(`Installing matterbridge with prefix ${NPM_CONFIG_PREFIX} and cache ${NPM_CONFIG_CACHE}`, output?.toString());
      output = execSync(`npm install . --omit=dev --silent --no-audit --no-fund --cache=${NPM_CONFIG_CACHE} --prefix=${NPM_CONFIG_PREFIX}`, {
        stdio: 'inherit',
        env: { ...process.env, npm_config_prefix: NPM_CONFIG_PREFIX, npm_config_cache: NPM_CONFIG_CACHE },
      });
    } catch (error) {
      // console.log(`Installing matterbridge with prefix ${NPM_CONFIG_PREFIX} and cache ${NPM_CONFIG_CACHE}`, output?.toString());
      output = execSync(`sudo npm install . --omit=dev --silent --no-audit --no-fund --cache=${NPM_CONFIG_CACHE} --prefix=${NPM_CONFIG_PREFIX}`, {
        stdio: 'inherit',
        env: { ...process.env, npm_config_prefix: NPM_CONFIG_PREFIX, npm_config_cache: NPM_CONFIG_CACHE },
      });
    }
    try {
      // console.log(`Installing plugin1 with prefix ${NPM_CONFIG_PREFIX} and cache ${NPM_CONFIG_CACHE}`, output?.toString());
      output = execSync(`npm install ./packages/core/src/mock/plugin1 --omit=dev --silent --no-audit --no-fund --cache=${NPM_CONFIG_CACHE} --prefix=${NPM_CONFIG_PREFIX}`, {
        stdio: 'inherit',
        env: { ...process.env, npm_config_prefix: NPM_CONFIG_PREFIX, npm_config_cache: NPM_CONFIG_CACHE },
      });
      // console.log(`Installing plugin4 with prefix ${NPM_CONFIG_PREFIX} and cache ${NPM_CONFIG_CACHE}`, output?.toString());
      output = execSync(`npm install ./packages/core/src/mock/plugin4 --omit=dev --silent --no-audit --no-fund --cache=${NPM_CONFIG_CACHE} --prefix=${NPM_CONFIG_PREFIX}`, {
        stdio: 'inherit',
        env: { ...process.env, npm_config_prefix: NPM_CONFIG_PREFIX, npm_config_cache: NPM_CONFIG_CACHE },
      });
    } catch (error) {
      // console.log(`Installing plugin1 and plugin4 with prefix ${NPM_CONFIG_PREFIX} and cache ${NPM_CONFIG_CACHE}`, output?.toString());
    }
    expect(plugins.length).toBe(0);
  }, 60000);

  test('add/disable/enable/remove plugin matterbridge-mock4', async () => {
    await setDebug(false);
    expect(plugins.length).toBe(0);
    expect(await plugins.add('matterbridge-mock4')).not.toBeNull();
    expect((plugins as any).log.log).toHaveBeenCalledWith(LogLevel.INFO, `Added plugin ${plg}matterbridge-mock4${nf}`);
    expect(plugins.length).toBe(1);
    const plugin = plugins.get('matterbridge-mock4');
    expect(plugin).not.toBeUndefined();
    expect(plugin?.name).toBe('matterbridge-mock4');
    expect(plugin?.enabled).toBe(true);

    expect(await plugins.disable('matterbridge-mock4')).not.toBeNull();
    expect((plugins as any).log.log).toHaveBeenCalledWith(LogLevel.INFO, `Disabled plugin ${plg}matterbridge-mock4${nf}`);
    expect(plugins.length).toBe(1);
    expect(plugin?.enabled).toBe(false);

    expect(await plugins.enable('matterbridge-mock4')).not.toBeNull();
    expect((plugins as any).log.log).toHaveBeenCalledWith(LogLevel.INFO, `Enabled plugin ${plg}matterbridge-mock4${nf}`);
    expect(plugins.length).toBe(1);
    expect(plugin?.enabled).toBe(true);

    expect(await plugins.remove('matterbridge-mock4')).not.toBeNull();
    expect((plugins as any).log.log).toHaveBeenCalledWith(LogLevel.INFO, `Removed plugin ${plg}matterbridge-mock4${nf}`);
    expect(plugins.length).toBe(0);
  });

  test('save to storage', async () => {
    await setDebug(false);
    (plugins as any)._plugins.set('matterbridge-mock1', {
      name: 'matterbridge-mock1',
      path: './packages/core/src/mock/plugin1/package.json',
      type: 'Unknown',
      version: '1.0.0',
      description: 'To update',
      author: 'To update',
    });
    (plugins as any)._plugins.set('matterbridge-mock2', {
      name: 'matterbridge-mock2',
      path: './packages/core/src/mock/plugin2/package.json',
      type: 'Unknown',
      version: '1.0.0',
      description: 'To update',
      author: 'To update',
    });
    (plugins as any)._plugins.set('matterbridge-mock3', {
      name: 'matterbridge-mock3',
      path: './packages/core/src/mock/plugin3/package.json',
      type: 'Unknown',
      version: '1.0.0',
      description: 'To update',
      author: 'To update',
    });
    expect(await plugins.saveToStorage()).toBe(3);
    plugins.clear();
    expect(await plugins.saveToStorage()).toBe(0);
  });

  test('add plugin matterbridge-xyz', async () => {
    expect(plugins.length).toBe(0);
    const plugin = await plugins.add('matterbridge-xyz');
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Failed to add plugin ${plg}matterbridge-xyz${er}: package.json not found`);
    expect(plugin).toBeNull();
    expect(plugins.length).toBe(0);
  });

  test('add plugin matterbridge-mock1', async () => {
    expect(plugins.length).toBe(0);
    const plugin = await plugins.add('matterbridge-mock1');
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Added plugin ${plg}matterbridge-mock1${nf}`);
    expect(plugin).not.toBeNull();
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;
    expect(plugin.name).toBe('matterbridge-mock1');
    expect(plugin.type).toBe('AnyPlatform');
    expect(plugins.length).toBe(1);

    loggerLogSpy.mockClear();
    expect(await plugins.add('matterbridge-mock1')).toBe(null);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Plugin ${plg}matterbridge-mock1${nf} already registered`);
    expect(plugins.length).toBe(1);

    const newPlugin = plugins.get('matterbridge-mock1');
    expect(newPlugin).not.toBeUndefined();
    if (!newPlugin) return;
    expect(newPlugin.name).toBe('matterbridge-mock1');
    expect(newPlugin.type).toBe('AnyPlatform');
  });

  test('add plugin matterbridge-mock4', async () => {
    expect(plugins.length).toBe(1);
    const plugin = await plugins.add('matterbridge-mock4');
    expect((plugins as any).log.log).toHaveBeenCalledWith(LogLevel.INFO, `Added plugin ${plg}matterbridge-mock4${nf}`);
    expect(plugin).not.toBeNull();
    expect(plugins.length).toBe(2);

    const newPlugin = plugins.get('matterbridge-mock4');
    expect(newPlugin).not.toBeUndefined();
    if (!newPlugin) return;
    expect(newPlugin.name).toBe('matterbridge-mock4');
    expect(newPlugin.type).toBe('AnyPlatform');
  });

  test('load default config plugin matterbridge-mock4', async () => {
    let configFileName = path.join(NPM_CONFIG_PREFIX, 'node_modules', `matterbridge-mock4`, `matterbridge-mock4.config.json`);
    // oxlint-disable-next-line typescript/explicit-function-return-type
    const deleteConfig = async () => {
      try {
        await fs.unlink(configFileName);
      } catch (error) {
        // Ignore error
      }
    };
    await deleteConfig();
    configFileName = path.join(matterbridge.matterbridgeDirectory, `matterbridge-mock4.config.json`);
    expect(plugins.length).toBe(2);
    const plugin = plugins.get('matterbridge-mock4');
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;
    const defaultConfigFile = plugin.path.replace('package.json', `${plugin.name}.config.json`);

    // Test write error
    await deleteConfig();
    spyOn(fs, 'writeFile').mockImplementationOnce(() => {
      throw new Error('Test write error');
    });
    let config = await plugins.loadConfig(plugin);
    expect(config).toEqual({ name: 'matterbridge-mock4', type: 'AnyPlatform', version: '1.0.0', debug: false, unregisterOnShutdown: false });
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.ERROR,
      expect.stringContaining(`Error creating config file ${configFileName} for plugin ${plg}${plugin.name}${er}: Test write error`),
    );
    loggerLogSpy.mockClear();

    // Test access error
    await deleteConfig();
    spyOn(fs, 'access').mockImplementationOnce(() => {
      throw new Error('Test access error');
    });
    config = await plugins.loadConfig(plugin);
    expect(config).toEqual({ name: 'matterbridge-mock4', type: 'AnyPlatform', version: '1.0.0', debug: false, unregisterOnShutdown: false });
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.ERROR,
      expect.stringContaining(`Error accessing config file ${configFileName} for plugin ${plg}${plugin.name}${er}: Test access error`),
    );
    loggerLogSpy.mockClear();

    // Test create new config file
    await deleteConfig();
    config = await plugins.loadConfig(plugin);
    expect(config).toEqual({ name: 'matterbridge-mock4', type: 'AnyPlatform', version: '1.0.0', debug: false, unregisterOnShutdown: false });
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Config file ${configFileName} for plugin ${plg}${plugin.name}${db} does not exist, creating new config file...`);
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.DEBUG,
      `Default config file ${defaultConfigFile} for plugin ${plg}${plugin.name}${db} does not exist, creating new config file...`,
    );
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Created config file ${configFileName} for plugin ${plg}${plugin.name}${db}.`);
    loggerLogSpy.mockClear();

    // Test load config file
    config = await plugins.loadConfig(plugin);
    expect(config).toEqual({ name: 'matterbridge-mock4', type: 'AnyPlatform', version: '1.0.0', debug: false, unregisterOnShutdown: false });
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Loaded config file ${configFileName} for plugin ${plg}${plugin.name}${db}.`);
    loggerLogSpy.mockClear();

    // Test default values false for debug and unregisterOnShutdown
    (config as any).debug = undefined;
    (config as any).unregisterOnShutdown = undefined;
    await plugins.saveConfigFromJson(plugin, config);
    config = await plugins.loadConfig(plugin);
    expect(config).toEqual({ name: 'matterbridge-mock4', type: 'AnyPlatform', version: '1.0.0', debug: false, unregisterOnShutdown: false });
    loggerLogSpy.mockClear();

    // Test default config file in plugin package path
    await deleteConfig();
    await fs.writeFile(defaultConfigFile, JSON.stringify(config, null, 2), 'utf8');
    await plugins.loadConfig(plugin);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Config file ${configFileName} for plugin ${plg}${plugin.name}${db} does not exist, creating new config file...`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Loaded default config file ${defaultConfigFile} for plugin ${plg}${plugin.name}${db}.`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Created config file ${configFileName} for plugin ${plg}${plugin.name}${db}.`);
    loggerLogSpy.mockClear();
  });

  test('save config from plugin matterbridge-mock4', async () => {
    expect(plugins.length).toBe(2);
    const plugin = plugins.get('matterbridge-mock4');
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;
    expect(plugin.loaded).toBeFalsy();
    expect(plugin.platform).toBeUndefined();
    expect(plugin.started).toBeFalsy();
    expect(plugin.configured).toBeFalsy();
    expect(plugin.error).toBeFalsy();
    // npm installs the local plugin as a symlink. Node imports it from the real path (src/mock/plugin4), where its
    // relative imports ('../../matterbridgeAccessoryPlatform.js') resolve; Bun keeps the symlinked path, so use the real one.
    plugin.path = realpathSync(plugin.path);
    await plugins.shutdown(plugin, 'Test with Jest', true, true);
    const platform = await plugins.load(plugin);
    expect(platform).toBeDefined();
    expect(plugin.platform).toBeDefined();
    if (!platform || !plugin.platform) return;
    await platform.ready;
    expect(plugin.name).toBe('matterbridge-mock4');
    expect(plugin.type).toBe('AccessoryPlatform');
    loggerLogSpy.mockClear();

    // Test save config error from plugin
    const config = plugin.platform.config;
    plugin.platform.config = undefined as unknown as PlatformConfig;
    await expect(plugins.saveConfigFromPlugin(plugin)).rejects.toThrow(`Error saving config file for plugin ${plg}${plugin.name}${er}: config not found`);
    plugin.platform.config = config;
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Error saving config file for plugin ${plg}${plugin.name}${er}: config not found`);
    loggerLogSpy.mockClear();

    // Test save config write error from plugin
    spyOn(fs, 'writeFile').mockImplementationOnce(() => {
      throw new Error('Test error');
    });
    await expect(plugins.saveConfigFromPlugin(plugin)).rejects.toThrow();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`Error saving config file`));
    loggerLogSpy.mockClear();

    // Test save config from plugin
    await plugins.saveConfigFromPlugin(plugin, true);
    expect(plugin.restartRequired).toBe(true);
    const configFile = path.join(matterbridge.matterbridgeDirectory, `${plugin.name}.config.json`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Saved config file ${configFile} for plugin ${plg}${plugin.name}${db}`);

    await plugins.shutdown(plugin, 'Test with Jest', true, true);
  });

  test('save config from json matterbridge-mock4', async () => {
    expect(plugins.length).toBe(2);
    const plugin = plugins.get('matterbridge-mock4');
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;
    const platform = await plugins.load(plugin);
    expect(platform).toBeDefined();
    if (!plugin.platform) return;
    expect(plugin.name).toBe('matterbridge-mock4');
    expect(plugin.type).toBe('AccessoryPlatform');

    // Test save config error from json
    let config = await plugins.loadConfig(plugin);
    (config as any).name = undefined;
    loggerLogSpy.mockClear();
    await plugins.saveConfigFromJson(plugin, config);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`Error saving config file for plugin ${plg}${plugin.name}${er}.`), expect.any(Object));
    loggerLogSpy.mockClear();

    // Test save config write error from json
    spyOn(fs, 'writeFile').mockImplementationOnce(() => {
      throw new Error('Test error');
    });
    config = await plugins.loadConfig(plugin);
    await plugins.saveConfigFromJson(plugin, config);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`Error saving config file`));
    loggerLogSpy.mockClear();

    // Test save config onConfigChanged error from json
    spyOn(plugin.platform, 'onConfigChanged').mockImplementationOnce(async () => {
      throw new Error('Test error');
    });
    config = await plugins.loadConfig(plugin);
    await plugins.saveConfigFromJson(plugin, config);
    await wait(250);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`Error calling onConfigChanged for plugin ${plg}${plugin.name}${er}`));
    loggerLogSpy.mockClear();

    // Test save config from json
    config = await plugins.loadConfig(plugin);
    await plugins.saveConfigFromJson(plugin, config, true);
    expect(plugin.restartRequired).toBe(true);
    const configFile = path.join(matterbridge.matterbridgeDirectory, `${plugin.name}.config.json`);
    expect((plugins as any).log.log).toHaveBeenCalledWith(LogLevel.DEBUG, `Saved config file ${configFile} for plugin ${plg}${plugin.name}${db}`);

    await plugins.shutdown(plugin, 'Test with Jest', true, true);
    unlinkSync(path.join('packages', 'core', 'src', 'mock', 'plugin4', `matterbridge-mock4.config.json`));
  });

  test('load schema plugin matterbridge-mock4', async () => {
    expect(plugins.length).toBe(2);
    const plugin = plugins.get('matterbridge-mock4');
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;
    const schemaFile = plugin.path.replace('package.json', `${plugin.name}.schema.json`);
    try {
      await fs.writeFile(schemaFile, JSON.stringify(plugins.getDefaultSchema(plugin), null, 2), 'utf8');
    } catch (error) {
      // Ignore error
      // console.error('writeFile:', schemaFile, error);
    }

    const schema = await plugins.loadSchema(plugin);
    expect((plugins as any).log.log).toHaveBeenCalledWith(LogLevel.DEBUG, `Loaded schema file ${schemaFile} for plugin ${plg}${plugin.name}${db}.`);
    expect(schema).not.toBeUndefined();
    expect(schema).not.toBeNull();
    expect(schema.title).toBe(plugin.description);
    expect(schema.description).toBeDefined();
    expect(schema.type).toBe('object');
    expect(schema.properties).toBeDefined();
    expect((schema.properties as any).name).toBeDefined();
    expect((schema.properties as any).type).toBeDefined();
    expect((schema.properties as any).debug).toBeDefined();
    expect((schema.properties as any).unregisterOnShutdown).toBeDefined();
  });

  test('load default schema plugin matterbridge-mock4', async () => {
    expect(plugins.length).toBe(2);
    const plugin = plugins.get('matterbridge-mock4');
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;
    const schemaFile = plugin.path.replace('package.json', `${plugin.name}.schema.json`);
    try {
      await fs.unlink(schemaFile);
    } catch (error) {
      // Ignore error
      // console.error('unlink:', schemaFile, error);
    }

    const schema = await plugins.loadSchema(plugin);
    expect((plugins as any).log.log).toHaveBeenCalledWith(
      LogLevel.DEBUG,
      expect.stringContaining(`Schema file ${schemaFile} for plugin ${plg}${plugin.name}${db} not found. Loading default schema.`),
    );
    expect(schema).not.toBeUndefined();
    expect(schema).not.toBeNull();
    expect(schema.title).toBe(plugin.description);
    expect(schema.description).toBeDefined();
    expect(schema.type).toBe('object');
    expect(schema.properties).toBeDefined();
    expect((schema.properties as any).name).toBeDefined();
    expect((schema.properties as any).type).toBeDefined();
    expect((schema.properties as any).debug).toBeDefined();
    expect((schema.properties as any).unregisterOnShutdown).toBeDefined();
  });

  test('should not load plugin matterbridge-mock4 if parse error', async () => {
    const plugin = plugins.get('matterbridge-mock1');
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;

    loggerLogSpy.mockClear();
    plugin.enabled = false;
    await plugins.load(plugin, false, 'Test with Jest');
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Plugin ${plg}${plugin.name}${er} not enabled`);
    plugin.enabled = true;

    loggerLogSpy.mockClear();
    const savedPlatform = plugin.platform;
    plugin.platform = {} as unknown as MatterbridgePlatform;
    await plugins.load(plugin, false, 'Test with Jest');
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Plugin ${plg}${plugin.name}${er} already loaded`);
    plugin.platform = savedPlatform;

    loggerLogSpy.mockClear();
    jsonParseSpy.mockImplementationOnce(() => {
      throw new Error('Test error');
    });
    const platform = await plugins.load(plugin, false, 'Test with Jest');
    expect(platform).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`Failed to load plugin ${plg}${plugin?.name}${er}: Test error`));
    plugin.error = false;
  });

  test('should not load plugin test without default export', async () => {
    const plugin = await plugins.add('./packages/core/src/mock/plugintest');
    expect(plugin).not.toBeNull();
    expect(plugin).toBeDefined();
    if (!plugin) return;
    await plugins.load(plugin, false, 'Test with Jest');
    await plugins.remove(plugin.name);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`does not provide a default export`));
  });

  test('should not load plugin test without wrong brand', async () => {
    const plugin = await plugins.add('./packages/core/src/mock/pluginwronginstance');
    expect(plugin).not.toBeNull();
    if (!plugin) return;
    const platform = await plugins.load(plugin, false, 'Test with Jest');
    expect(platform).toBeUndefined();
    expect(plugin.error).toBeTruthy();
    await plugins.remove(plugin.name);
  });

  test('load plugin matterbridge-mock4', async () => {
    const plugin = plugins.get('matterbridge-mock4');
    expect(plugin).toBeDefined();
    if (!plugin) return;

    expect(await plugins.load('unknown')).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Plugin ${plg}unknown${er} not found`);

    const platform = await plugins.load(plugin, false, 'Test with Jest');
    expect(platform).toBeDefined();
    if (!platform) return;

    expect(await plugins.load('matterbridge-mock4')).toBeDefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Plugin ${plg}${plugin.name}${er} already loaded`);

    expect(platform.matterbridge).toBeDefined();
    expect(platform.log).toBeDefined();
    expect(platform.config).toBeDefined();
    expect(platform.name).toBe('matterbridge-mock4');
    expect(platform.type).toBe('AccessoryPlatform');
    expect(platform.version).toBeDefined();
    expect(platform.version).not.toBe('');

    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Loading plugin ${plg}${plugin.name}${nf} type ${typ}${plugin.type}${nf}`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.NOTICE, expect.stringContaining(`Loaded plugin ${plg}${plugin.name}${nt} type ${typ}${platform.type}${nt}`));
    expect(plugin.name).toBe('matterbridge-mock4');
    expect(plugin.type).toBe('AccessoryPlatform');
    expect(plugin.platform).toBeDefined();
    expect(plugin.loaded).toBe(true);
    expect(plugin.registeredDevices).toBe(0);
    expect(plugin.configJson).toBeDefined();
    expect(plugin.schemaJson).toBeDefined();
  });

  test('should not start plugin matterbridge-mock4 if not loaded', async () => {
    const plugin = plugins.get('matterbridge-mock4');
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;
    expect(plugin.name).toBe('matterbridge-mock4');
    expect(plugin.type).toBe('AccessoryPlatform');
    expect(plugin.loaded).toBeTruthy();
    expect(plugin.started).toBeFalsy();
    expect(plugin.configured).toBeFalsy();

    plugin.loaded = false;
    const result = await plugins.start(plugin, 'Test with Jest');
    expect(result).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Plugin ${plg}${plugin?.name}${er} not loaded`);
    plugin.loaded = true;
  });

  test('should not start plugin matterbridge-mock4 if no platform', async () => {
    const plugin = plugins.get('matterbridge-mock4');
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;
    expect(plugin.name).toBe('matterbridge-mock4');
    expect(plugin.type).toBe('AccessoryPlatform');
    expect(plugin.loaded).toBeTruthy();
    expect(plugin.started).toBeFalsy();
    expect(plugin.configured).toBeFalsy();

    const platform = plugin.platform;
    plugin.platform = undefined;
    const result = await plugins.start(plugin, 'Test with Jest', false);
    expect(result).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Plugin ${plg}${plugin?.name}${er} no platform found`);
    plugin.platform = platform;
  });

  test('should not start plugin matterbridge-mock4 if already started', async () => {
    const plugin = plugins.get('matterbridge-mock4');
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;
    expect(plugin.name).toBe('matterbridge-mock4');
    expect(plugin.type).toBe('AccessoryPlatform');
    expect(plugin.loaded).toBeTruthy();
    expect(plugin.started).toBeFalsy();
    expect(plugin.configured).toBeFalsy();

    plugin.started = true;
    const result = await plugins.start(plugin, 'Test with Jest', false);
    expect(result).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Plugin ${plg}${plugin?.name}${er} already started`);
    plugin.started = false;
  });

  test('should log start plugin matterbridge-mock4 if it throws', async () => {
    const plugin = plugins.get('matterbridge-mock4');
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;
    expect(plugin.name).toBe('matterbridge-mock4');
    expect(plugin.type).toBe('AccessoryPlatform');
    expect(plugin.loaded).toBeTruthy();
    expect(plugin.started).toBeFalsy();
    expect(plugin.configured).toBeFalsy();
    expect(plugin.platform).toBeDefined();
    if (!plugin.platform) return;
    spyOn(plugin.platform, 'onStart').mockImplementationOnce(() => {
      throw new Error('Test error');
    });
    const result = await plugins.start(plugin, 'Test with Jest', false);
    expect(result).toBeUndefined();
    expect(plugin.error).toBeTruthy();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Starting plugin ${plg}${plugin.name}${nf} type ${typ}${plugin?.type}${nf}`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`Failed to start plugin ${plg}${plugin.name}${er}: Test error`));
    plugin.error = false;
  });

  test('start plugin matterbridge-mock4', async () => {
    let plugin = plugins.get('matterbridge-mock4');
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;
    expect(plugin.name).toBe('matterbridge-mock4');
    expect(plugin.type).toBe('AccessoryPlatform');
    expect(plugin.loaded).toBeTruthy();
    expect(plugin.platform).toBeDefined();
    expect(plugin.started).toBeFalsy();
    expect(plugin.configured).toBeFalsy();

    expect(await plugins.start('unknown')).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Plugin ${plg}unknown${er} not found`);

    plugin = await plugins.start(plugin, 'Test with Jest', false);
    expect(plugin).toBeDefined();
    if (!plugin) return;

    expect(await plugins.start('matterbridge-mock4')).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Plugin ${plg}${plugin.name}${er} already started`);

    expect(plugin.started).toBe(true);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Starting plugin ${plg}${plugin?.name}${nf} type ${typ}${plugin?.type}${nf}`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.NOTICE, `Started plugin ${plg}${plugin?.name}${nt} type ${typ}${plugin?.type}${nt}`);
  });

  test('configure plugin matterbridge-mock4 should log errors', async () => {
    const plugin = plugins.get('matterbridge-mock4');
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;
    expect(plugin.loaded).toBeTruthy();
    expect(plugin.started).toBeTruthy();
    expect(plugin.configured).toBeFalsy();

    expect(await plugins.configure('unknown')).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Plugin ${plg}unknown${er} not found`);

    plugin.loaded = false;
    expect(await plugins.configure(plugin)).toBeUndefined();
    plugin.loaded = true;
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Plugin ${plg}${plugin?.name}${er} not loaded`);

    plugin.started = false;
    expect(await plugins.configure(plugin)).toBeUndefined();
    plugin.started = true;
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Plugin ${plg}${plugin?.name}${er} not started`);

    const platform = plugin.platform;
    plugin.platform = undefined;
    expect(await plugins.configure(plugin)).toBeUndefined();
    plugin.platform = platform;
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Plugin ${plg}${plugin?.name}${er} no platform found`);

    plugin.configured = true;
    expect(await plugins.configure(plugin)).toBeUndefined();
    plugin.configured = false;
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Plugin ${plg}${plugin?.name}${db} already configured`);
  });

  test('configure plugin matterbridge-mock4 should log if it throws', async () => {
    const plugin = plugins.get('matterbridge-mock4');
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;
    expect(plugin.loaded).toBeTruthy();
    expect(plugin.started).toBeTruthy();
    expect(plugin.configured).toBeFalsy();

    // Spy on and mock the configure method to throw an error once
    if (plugin.platform) {
      const configureSpy = spyOn(plugin.platform, 'onConfigure').mockImplementationOnce(() => {
        throw new Error('Test error');
      });
    }
    await plugins.configure(plugin);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`Failed to configure plugin ${plg}${plugin.name}${er}: Test error`));
  });

  test('configure plugin matterbridge-mock4', async () => {
    let plugin = plugins.get('matterbridge-mock4');
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;
    expect(plugin.loaded).toBeTruthy();
    expect(plugin.started).toBeTruthy();
    expect(plugin.configured).toBeFalsy();
    plugin = await plugins.configure(plugin);
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;

    expect(await plugins.configure('matterbridge-mock4')).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Plugin ${plg}${plugin.name}${db} already configured`);

    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Configuring plugin ${plg}${plugin?.name}${nf} type ${typ}${plugin?.type}${nf}`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.NOTICE, `Configured plugin ${plg}${plugin?.name}${nt} type ${typ}${plugin?.type}${nt}`);
    expect(plugin).not.toBeUndefined();
    expect(plugin.configured).toBe(true);
  });

  test('should not shutdown plugin matterbridge-mock4', async () => {
    const plugin = plugins.get('matterbridge-mock4');
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;
    expect(plugin.loaded).toBeTruthy();
    expect(plugin.started).toBeTruthy();
    expect(plugin.configured).toBeTruthy();

    plugin.loaded = false;
    let result = await plugins.shutdown(plugin, 'Test with Jest', true, false);
    expect(result).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Plugin ${plg}${plugin.name}${db} not loaded`);
    plugin.loaded = true;

    loggerLogSpy.mockClear();
    plugin.started = false;
    result = await plugins.shutdown(plugin, 'Test with Jest', true, false);
    expect(result).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Plugin ${plg}${plugin.name}${db} not started`);
    plugin.started = true;

    loggerLogSpy.mockClear();
    const platform = plugin.platform;
    plugin.platform = undefined;
    plugin.configured = false;
    result = await plugins.shutdown(plugin, 'Test with Jest', true, false);
    expect(result).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Plugin ${plg}${plugin.name}${db} not configured`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Plugin ${plg}${plugin.name}${db} no platform found`);
    plugin.configured = true;
    plugin.platform = platform;

    loggerLogSpy.mockClear();
    expect(plugin.platform).toBeDefined();
    if (!plugin.platform) return;
    spyOn(plugin.platform, 'onShutdown').mockImplementationOnce(() => {
      throw new Error('Test error');
    });
    result = await plugins.shutdown(plugin, 'Test with Jest', true, false);
    expect(result).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`Failed to shut down plugin ${plg}${plugin.name}${er}: Test error`));
  });

  test('shutdown plugin matterbridge-mock4', async () => {
    let plugin = plugins.get('matterbridge-mock4');
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;
    expect(plugin.loaded).toBeTruthy();
    expect(plugin.started).toBeTruthy();
    expect(plugin.configured).toBeTruthy();

    expect(await plugins.shutdown('unknown')).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, `Plugin ${plg}unknown${er} not found`);

    plugin = await plugins.shutdown(plugin, 'Test with Jest', true);
    expect(plugin).toBeDefined();
    if (!plugin) return;

    expect(await plugins.shutdown('matterbridge-mock4')).toBeUndefined();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Plugin ${plg}${plugin.name}${db} not loaded`);

    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, `Shutting down plugin ${plg}${plugin.name}${nf}: Test with Jest...`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.NOTICE, `Shutdown of plugin ${plg}${plugin.name}${nt} completed`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Removing all bridged endpoints for plugin ${plg}${plugin.name}${db}`);
    expect(plugin.locked).toBe(undefined);
    expect(plugin.error).toBe(undefined);
    expect(plugin.loaded).toBe(undefined);
    expect(plugin.started).toBe(undefined);
    expect(plugin.configured).toBe(undefined);
    expect(plugin.platform).toBe(undefined);

    expect(await plugins.saveToStorage()).toBe(2);
  });

  test('load, start with configure and shutdown plugin matterbridge-mock4', async () => {
    const plugin = plugins.get('matterbridge-mock4');
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;
    expect(plugin.locked).toBe(undefined);
    expect(plugin.error).toBe(undefined);
    expect(plugin.loaded).toBe(undefined);
    expect(plugin.started).toBe(undefined);
    expect(plugin.configured).toBe(undefined);
    expect(plugin.platform).toBe(undefined);

    const platform = await plugins.load(plugin);
    expect(platform).toBeDefined();
    await plugins.start(plugin, 'Test with Jest', true);
    expect(plugin.locked).toBe(undefined);
    expect(plugin.error).toBe(undefined);
    expect(plugin.loaded).toBe(true);
    expect(plugin.started).toBe(true);
    expect(plugin.configured).toBe(true);
    expect(plugin.platform).toBeDefined();
    await plugins.shutdown(plugin, 'Test with Jest', true);
    expect(plugin.locked).toBe(undefined);
    expect(plugin.error).toBe(undefined);
    expect(plugin.loaded).toBe(undefined);
    expect(plugin.started).toBe(undefined);
    expect(plugin.configured).toBe(undefined);
    expect(plugin.platform).toBe(undefined);
  });

  test('load, start and configure in parallel plugin matterbridge-mock1', async () => {
    const plugin = plugins.get('matterbridge-mock1');
    expect(plugin).not.toBeUndefined();
    if (!plugin) return;
    const config = await plugins.loadConfig(plugin);
    config.whiteList = ['No devices'];
    await plugins.saveConfigFromJson(plugin, config);

    void plugins.load(plugin, true, 'Test with Jest', true);
    expect(plugin.loaded).toBe(undefined);
    expect(plugin.started).toBe(undefined);
    expect(plugin.configured).toBe(undefined);
    await waiter(
      'Plugin to start',
      () => {
        return plugin.configured === true && plugin.started === true && plugin.loaded === true;
      },
      true,
      30000,
      100,
      true,
    );
    expect(plugin.loaded).toBe(true);
    expect(plugin.started).toBe(true);
    expect(plugin.configured).toBe(true);
  }, 30000);

  test('shutdown plugin matterbridge-mock1', async () => {
    let plugin = plugins.get('matterbridge-mock1');
    expect(plugin).not.toBeUndefined();
    expect(plugin?.loaded).toBeTruthy();
    expect(plugin?.started).toBeTruthy();
    expect(plugin?.configured).toBeTruthy();
    if (!plugin) return;

    plugin = await plugins.shutdown(plugin, 'Test with Jest', true);
    expect(plugin).not.toBeUndefined();

    // oxlint-disable-next-line typescript/non-nullable-type-assertion-style
    await plugins.shutdown(plugin as Plugin, 'Test with Jest');
  });

  // Useless test to uninstall matterbridge globally and mocked plugins
  /*
  test('uninstall matterbridge globally and mocked plugins', async () => {
    execSync(`npm uninstall matterbridge --silent --no-audit --no-fund --prefix=${NPM_CONFIG_PREFIX}`, {
      stdio: 'inherit',
      env: { ...process.env, npm_config_prefix: NPM_CONFIG_PREFIX },
    });
    execSync(`npm uninstall ./src/mock/plugin1 --silent --no-audit --no-fund --prefix=${NPM_CONFIG_PREFIX}`, {
      stdio: 'inherit',
      env: { ...process.env, npm_config_prefix: NPM_CONFIG_PREFIX },
    });
    execSync(`npm uninstall ./src/mock/plugin4 --silent --no-audit --no-fund --prefix=${NPM_CONFIG_PREFIX}`, {
      stdio: 'inherit',
      env: { ...process.env, npm_config_prefix: NPM_CONFIG_PREFIX },
    });
    expect(plugins.length).toBe(2);
  }, 60000);
  */

  test('Matterbridge.destroyInstance()', async () => {
    // Destroy the Matterbridge instance
    await destroyInstance(matterbridge);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.NOTICE, expect.stringContaining('Cleanup completed. Shutting down...'));
    // Close mDNS instance
    await closeMdnsInstance(matterbridge);
    // Close runtime instance
    await closeRuntimeInstance(matterbridge);
    await fs.rm(NPM_CONFIG_PREFIX, { recursive: true, force: true });
  });
});
