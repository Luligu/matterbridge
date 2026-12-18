/**
 * @file packages/core/src/behaviors/powerSourceServer.ts
 * @description This file contains the MatterbridgePowerSourceServer class of Matterbridge.
 * @author Luca Liguori
 * @created 2026-03-28
 * @version 1.0.0
 * @license Apache-2.0
 *
 * Copyright 2026, 2027, 2028 Luca Liguori.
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

import { PowerSourceServer } from '@matter/node/behaviors/power-source';
import type { EndpointNumber } from '@matter/types/datatype';

import type { MatterbridgeEndpoint } from '../matterbridgeEndpoint.js';
import { MatterbridgeServer } from './matterbridgeServer.js';

/**
 * PowerSource server that records the powered endpoints once at startup.
 */
export class MatterbridgePowerSourceServer extends PowerSourceServer {
  /** The endpoint that owns this behavior. Narrowed to MatterbridgeEndpoint: this server is only ever added to a Matterbridge endpoint. */
  declare readonly endpoint: MatterbridgeEndpoint;

  /**
   * Initializes state and updates endpointList when construction completes.
   */
  override async initialize(): Promise<void> {
    await super.initialize();

    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(`MatterbridgePowerSourceServer: initializing (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    // Matter 1.6.1 Core § 11.7.7.32: EndpointList "A cluster instance with a non-empty list SHALL include the endpoint, upon which the cluster instance resides."
    this.state.endpointList = [this.endpoint.number];
    this.endpoint.construction.onSuccess(async () => {
      device.log.debug(`MatterbridgePowerSourceServer: construction completed (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
      // Matter 1.6.1 Core § 9.12.2.3: a source powering the entire bridged device includes all its endpoints.
      const endpointList: EndpointNumber[] = [];
      this.endpoint.visit((endpoint) => {
        if (endpoint === this.endpoint || endpoint.lifecycle.isReady) endpointList.push(endpoint.number);
      });
      // Matter 1.6.1 Core § 11.7.7.32: EndpointList "SHALL indicate a list of endpoints that are powered by the source defined by this cluster."
      await this.endpoint.setStateOf(PowerSourceServer, { endpointList });
      device.log.debug(
        `MatterbridgePowerSourceServer: construction completed with endpointList ${endpointList.join(', ')} (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`,
      );
    });
  }
}
