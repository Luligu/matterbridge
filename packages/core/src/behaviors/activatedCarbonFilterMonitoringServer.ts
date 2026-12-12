/**
 * @file packages/core/src/behaviors/activatedCarbonFilterMonitoringServer.ts
 * @description This file contains the MatterbridgeActivatedCarbonFilterMonitoringServer class of Matterbridge.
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

/* oxlint-disable typescript/no-unsafe-type-assertion */

import { ActivatedCarbonFilterMonitoringServer } from '@matter/node/behaviors/activated-carbon-filter-monitoring';
import { ActivatedCarbonFilterMonitoring } from '@matter/types/clusters/activated-carbon-filter-monitoring';
import { ResourceMonitoring } from '@matter/types/clusters/resource-monitoring';

import type { MatterbridgeEndpoint } from '../matterbridgeEndpoint.js';
import type { ClusterAttributeValues } from '../matterbridgeEndpointCommandHandler.js';
import { MatterbridgeServer } from './matterbridgeServer.js';

/**
 * Activated carbon filter monitoring server that forwards reset commands and updates condition state.
 */
export class MatterbridgeActivatedCarbonFilterMonitoringServer extends ActivatedCarbonFilterMonitoringServer.with(
  ResourceMonitoring.Feature.Condition,
  ResourceMonitoring.Feature.Warning,
  ResourceMonitoring.Feature.ReplacementProductList,
) {
  /** The endpoint that owns this behavior. Narrowed to MatterbridgeEndpoint: this server is only ever added to a Matterbridge endpoint. */
  declare readonly endpoint: MatterbridgeEndpoint;

  /**
   * Resets filter condition to 100%.
   */
  override async resetCondition(): Promise<void> {
    const device = this.endpoint.stateOf(MatterbridgeServer);
    device.log.info(`MatterbridgeActivatedCarbonFilterMonitoringServer: resetting condition (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    await device.commandHandler.executeHandler('ActivatedCarbonFilterMonitoring.resetCondition', {
      command: 'resetCondition',
      request: {},
      cluster: MatterbridgeActivatedCarbonFilterMonitoringServer.id,
      attributes: this.state as unknown as ClusterAttributeValues<(typeof ActivatedCarbonFilterMonitoring)['attributes']>,
      endpoint: this.endpoint,
      context: this.context,
    });
    // Matter 1.6.1 Application Cluster § 2.8.7.1, § 2.8.6.2: Reset Condition to full resource availability, which is 100 when DegradationDirection is Down and 0 when it is Up.
    this.state.condition = this.state.degradationDirection === ResourceMonitoring.DegradationDirection.Up ? 0 : 100;
    // Matter 1.6.1 Application Cluster § 2.8.7.1: Reset ChangeIndication to OK, indicating readiness for use.
    this.state.changeIndication = ResourceMonitoring.ChangeIndication.Ok;
    // Matter 1.6.1 Application Cluster § 2.8.7.1: Invocation of this command may update LastChangedTime based on the server's clock.
    this.state.lastChangedTime = Math.floor(new Date().getTime() / 1000);
    device.log.debug(`MatterbridgeActivatedCarbonFilterMonitoringServer: resetCondition called (endpoint ${this.endpoint.maybeId}.${this.endpoint.maybeNumber})`);
    this.endpoint.emitCommand(ActivatedCarbonFilterMonitoring, 'resetCondition', {}, this.context);
  }
}
