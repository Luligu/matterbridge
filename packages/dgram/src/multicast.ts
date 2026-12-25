/**
 * @file packages/dgram/src/multicast.ts
 * @description This file contains the class Multicast.
 * @author Luca Liguori
 * @created 2025-03-22
 * @version 1.1.2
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

/* oxlint-disable unicorn/no-negated-condition */

// Node.js imports
import type { SocketType } from 'node:dgram';
import type { AddressInfo } from 'node:net';
import os from 'node:os';

import { getErrorMessage } from '@matterbridge/utils/error';
// AnsiLogger imports
import { BLUE, CYAN, db, RED, wr, YELLOW } from 'node-ansi-logger';

// Dgram imports
import { Dgram, interfaceZone } from './dgram.js';

export const MDNS_MULTICAST_IPV4_ADDRESS = '224.0.0.251';
export const MDNS_MULTICAST_IPV6_ADDRESS = 'ff02::fb';
export const MDNS_MULTICAST_PORT = 5353;

export const COAP_MULTICAST_IPV4_ADDRESS = '224.0.1.187';
export const COAP_MULTICAST_IPV6_ADDRESS = 'ff02::fd';
export const COAP_MULTICAST_PORT = 5683;

const OS_INTERFACES_REFRESH_INTERVAL = 30000; // 30 seconds

/**
 * This class implements a multicast dgram socket.
 */
export class Multicast extends Dgram {
  /** Timer that calls {@link refreshOsInterfaces} periodically while the socket is bound. */
  private osInterfacesRefreshTimer: NodeJS.Timeout | undefined;
  /** Additional groups requested until leaveGroup(), with the interfaces already joined for each. */
  private readonly additionalGroups = new Map<string, Set<string>>();
  /** Interface names from the last snapshot, since IPv4 addresses have no zone suffix. */
  private readonly ipv4InterfaceNames = new Map<string, string>();

  /** The multicast address to join. Example: '224.0.0.251' and 'ff02::fb' for mDNS. */
  multicastAddress: string;
  /** The multicast port to bind to. Example: 5353 for mDNS. */
  multicastPort: number;
  /** The outgoing multicast interface address. Defaults to the address derived from the interfaceName if not explicitly provided. */
  outgoingInterfaceAddress: string | undefined;
  /** The addresses of the joined multicast interfaces. */
  joinedInterfacesAddress: string[] = [];
  /** The selected outgoing multicast interface. */
  selectedOutgoingMulticastInterface: string | undefined;

  /**
   * Creates an instance of Multicast.
   *
   * @param {string} name - The name of the socket.
   * @param {string} multicastAddress - The multicast address to join.
   * @param {number} multicastPort - The port number to bind to.
   * @param {SocketType} socketType - The type of the socket (IPv4 or IPv6).
   * @param {boolean | undefined} reuseAddr - Whether to allow address reuse. Defaults to true.
   * @param {string} [interfaceName] - The name of the network interface to bind to. If provided, the interfaceAddress will be determined based on this name if not explicitly provided.
   * @param {string} [interfaceAddress] - The address of the network interface to bind to. If not provided, it will be determined based on the interfaceName.
   * @param {string} [outgoingInterfaceAddress] - The outgoing multicast interface passed to setMulticastInterface(): a local IPv4 address for udp4, `::%<name>` (`::%<index>` on Windows) for udp6. If not provided, it is derived from the interfaceAddress and interfaceName.
   */
  constructor(
    name: string,
    multicastAddress: string,
    multicastPort: number,
    socketType: SocketType,
    reuseAddr: boolean | undefined = true,
    interfaceName?: string,
    interfaceAddress?: string,
    outgoingInterfaceAddress?: string,
  ) {
    super(name, socketType, reuseAddr, interfaceName, interfaceAddress);
    this.multicastAddress = multicastAddress;
    this.multicastPort = multicastPort;
    this.outgoingInterfaceAddress = outgoingInterfaceAddress;
  }

  /**
   * Starts the dgram multicast socket.
   */
  start(): void {
    // Get the local ipv4 or ipv6 address to bind to.
    if (this.socketType === 'udp4') {
      this.log.debug(`Starting ipv4 dgram multicast socket...`);
      this.interfaceAddress = this.interfaceAddress ?? this.getIpv4InterfaceAddress(this.interfaceName);
    } else {
      this.log.debug(`Starting ipv6 dgram multicast socket...`);
      this.interfaceAddress = this.interfaceAddress ?? this.getIpv6InterfaceAddress(this.interfaceName);
    }
    this.log.debug(`Binding dgram multicast socket to ${BLUE}${this.interfaceAddress}${db}:${BLUE}${this.multicastPort}${db} on interface ${CYAN}${this.interfaceName}${db}`);
    this.socket.bind(this.multicastPort, this.interfaceAddress, () => {
      // The bind callback runs after the 'listening' and 'ready' listeners: a 'ready' listener may already have closed the socket.
      let address: AddressInfo;
      try {
        address = this.socket.address();
      } catch {
        this.log.debug(`Dgram multicast socket closed before the bind callback ran`);
        return;
      }
      this.log.debug(`Dgram multicast socket bound to ${BLUE}${address.family}${db} ${BLUE}${address.address}${db}:${BLUE}${address.port}${db}`);
      this.osInterfacesRefreshTimer = setInterval(() => this.refreshOsInterfaces(), OS_INTERFACES_REFRESH_INTERVAL).unref();
      this.socket.once('close', () => this.clearOsInterfacesRefreshTimer());
      this.emit('bound', address);
    });
  }

  /**
   * Event handler for the 'listening' event. This event is emitted when the socket starts listening for datagram messages.
   * A setup error, e.g. no external IPv4 address for the default outgoing interface or an outgoing interface that
   * setMulticastInterface() rejects, is logged and emitted as 'error' when there is a listener, and 'ready' is not emitted:
   * the error never escapes the 'listening' event as an uncaught exception.
   *
   * @param {AddressInfo} [address] - The address info.
   */
  override onListening(address: AddressInfo): void {
    try {
      this.setupMulticast(address);
    } catch (error) {
      const setupError = error instanceof Error ? error : new Error(getErrorMessage(error));
      this.log.error(`Dgram multicast socket setup failed: ${setupError.message}`);
      if (this.listenerCount('error') > 0) this.emit('error', setupError);
      return;
    }
    this.emit('ready', address);
  }

  /**
   * Enables broadcast and multicast on the listening socket, joins the multicast group on the interfaces and sets the outgoing multicast interface.
   *
   * @param {AddressInfo} address - The address info.
   * @throws {Error} If the outgoing interface cannot be resolved or setMulticastInterface() rejects it.
   */
  private setupMulticast(address: AddressInfo): void {
    this.log.debug(`Dgram multicast socket listening on ${BLUE}${address.family}${db} ${BLUE}${address.address}${db}:${BLUE}${address.port}${db}`);
    this.socket.setBroadcast(true);
    this.log.debug(`Dgram multicast socket broadcast enabled`);
    this.socket.setTTL(255);
    this.log.debug(`Dgram multicast socket TTL set to 255`);
    this.socket.setMulticastTTL(255);
    this.log.debug(`Dgram multicast socket multicast TTL set to 255`);
    this.socket.setMulticastLoopback(true);
    this.log.debug(`Dgram multicast socket multicast loopback enabled`);
    const excludedInterfaces = this.joinOsInterfaces(os.networkInterfaces());
    // A socket that joined no interface is ready but never receives the group traffic: warn instead of failing silently.
    if (this.joinedInterfacesAddress.length === 0) {
      this.log.warn(
        `Dgram multicast socket did not join multicast group ${BLUE}${this.multicastAddress}${wr} on any interface` +
          (excludedInterfaces.length > 0
            ? `: skipped the excluded interfaces ${excludedInterfaces.map((name) => `${CYAN}${name}${wr}`).join(', ')}. Set the interface name to use one of them`
            : ''),
      );
    }
    // Determine the outgoing multicast interface to use for sending multicast packets.
    this.selectedOutgoingMulticastInterface = this.outgoingInterfaceAddress ?? this.interfaceAddress;
    // If the interfaceAddress is 0.0.0.0, we need to set the default outgoing multicast interface to the first found IPv4 address.
    if (!this.outgoingInterfaceAddress && this.socketType === 'udp4' && this.interfaceAddress === '0.0.0.0') {
      this.selectedOutgoingMulticastInterface = this.getIpv4InterfaceAddress(this.interfaceName);
    }
    // If the interfaceAddress is '::', we need to set the default outgoing multicast interface to '::' + the scope ID.
    if (!this.outgoingInterfaceAddress && this.socketType === 'udp6' && this.interfaceAddress === '::') {
      this.selectedOutgoingMulticastInterface = '::' + this.getIpv6ScopeId(this.interfaceName);
    }
    if (this.selectedOutgoingMulticastInterface) {
      this.log.debug(
        `Dgram multicast socket setting multicastInterface to ${BLUE}${this.selectedOutgoingMulticastInterface}${db} for ${BLUE}${address.family}${db} ${BLUE}${address.address}${db}:${BLUE}${address.port}${db}`,
      );
      this.socket.setMulticastInterface(this.selectedOutgoingMulticastInterface);
      this.log.debug(`Dgram multicast socket multicastInterface set to ${BLUE}${this.selectedOutgoingMulticastInterface}${db}`);
    } else {
      this.log.debug(`Dgram multicast socket no outgoing interface address resolved; using system default multicast interface`);
    }
  }

  /**
   * Joins the multicast group on each eligible interface whose selected address is not already joined.
   *
   * @param {ReturnType<typeof os.networkInterfaces>} osInterfaces - The current OS network interfaces.
   * @returns {string[]} The excluded interface names for the startup warning.
   */
  private joinOsInterfaces(osInterfaces: ReturnType<typeof os.networkInterfaces>): string[] {
    const excludedInterfaces: string[] = [];
    this.ipv4InterfaceNames.clear();
    Object.entries(osInterfaces).forEach(([name, interfaces]) => {
      this.log.debug(`Dgram multicast socket processing interface ${CYAN}${name}${db}`);
      if (!interfaces) return;
      if (this.interfaceName && name !== this.interfaceName) return; // Only process the specified interface
      // Without an explicit interface, skip the excluded (VPN, virtual, AirDrop...) interfaces
      if (!this.interfaceName && this.excludedInterfaceNamePattern.test(name)) {
        this.log.debug(`Dgram multicast socket skipping excluded interface ${CYAN}${name}${db}`);
        excludedInterfaces.push(name);
        return;
      }
      let membershipInterfaceInfo: os.NetworkInterfaceInfo | undefined;
      let membershipInterfaceAddress: string | undefined;
      // Find the first ipv4 interface
      const ifaceIpv4 = interfaces.find((iface) => iface.family === 'IPv4' && this.socketType === 'udp4');
      if (ifaceIpv4) {
        membershipInterfaceInfo = ifaceIpv4;
        membershipInterfaceAddress = ifaceIpv4.address;
        for (const iface of interfaces) {
          if (iface.family === 'IPv4') this.ipv4InterfaceNames.set(iface.address, name);
        }
      }
      // Find the first IPv6 Address
      const ifaceIpv6 = interfaces.find((iface) => iface.family === 'IPv6' && this.socketType === 'udp6');
      if (ifaceIpv6) {
        membershipInterfaceInfo = ifaceIpv6;
        membershipInterfaceAddress = ifaceIpv6.address + (ifaceIpv6.scopeid !== undefined ? interfaceZone(name, ifaceIpv6.scopeid) : '');
      }
      // Find the first Unique Local Address (ULA) IPv6
      const ifaceUla = interfaces.find((iface) => iface.family === 'IPv6' && this.socketType === 'udp6' && iface.address.startsWith('fd'));
      if (ifaceUla) {
        membershipInterfaceInfo = ifaceUla;
        membershipInterfaceAddress = ifaceUla.address + (ifaceUla.scopeid !== undefined ? interfaceZone(name, ifaceUla.scopeid) : '');
      }
      // Find the first Unique Local Address (ULA) IPv6 with prefix length /64 (netmask ffff:ffff:ffff:ffff::)
      const ifaceUla64 = interfaces.find(
        (iface) => iface.family === 'IPv6' && this.socketType === 'udp6' && iface.address.startsWith('fd') && iface.netmask === 'ffff:ffff:ffff:ffff::',
      );
      if (ifaceUla64) {
        membershipInterfaceInfo = ifaceUla64;
        membershipInterfaceAddress = ifaceUla64.address + (ifaceUla64.scopeid !== undefined ? interfaceZone(name, ifaceUla64.scopeid) : '');
      }
      // Find the first Link-local IPv6 Address
      const ifaceLinkLocal = interfaces.find((iface) => iface.family === 'IPv6' && this.socketType === 'udp6' && iface.address.startsWith('fe80'));
      if (ifaceLinkLocal) {
        membershipInterfaceInfo = ifaceLinkLocal;
        membershipInterfaceAddress = ifaceLinkLocal.address + (ifaceLinkLocal.scopeid !== undefined ? interfaceZone(name, ifaceLinkLocal.scopeid) : '');
      }
      // Add the interface address to the multicast group
      if (membershipInterfaceInfo && membershipInterfaceAddress && !this.joinedInterfacesAddress.includes(membershipInterfaceAddress)) {
        try {
          this.socket.addMembership(this.multicastAddress, membershipInterfaceAddress);
          this.joinedInterfacesAddress.push(membershipInterfaceAddress);
          this.log.debug(
            `Dgram multicast socket joined multicast group ${BLUE}${this.multicastAddress}${db} on interface ${CYAN}${name}${db} ${BLUE}${membershipInterfaceInfo.family}${db} ${BLUE}${membershipInterfaceInfo.address}${db} ${BLUE}${membershipInterfaceInfo.scopeid}${db} >>> ${YELLOW}${membershipInterfaceAddress}${db}`,
          );
        } catch (error) {
          this.log.debug(
            `Dgram multicast socket failed to join multicast group ${BLUE}${this.multicastAddress}${db} on interface ${CYAN}${name}${db} ${BLUE}${membershipInterfaceInfo.family}${db} ${BLUE}${membershipInterfaceInfo.address}${db} ${BLUE}${membershipInterfaceInfo.scopeid}${db} >>> ${RED}${membershipInterfaceAddress}${db}: ${getErrorMessage(error)}`,
          );
        }
      }
    });
    // Restore additional groups on new interfaces and retry any failed joins.
    for (const group of this.additionalGroups.keys()) this.joinGroup(group);
    return excludedInterfaces;
  }

  /**
   * Joins an additional multicast group on current and future interfaces until leaveGroup() is called.
   * If no interface is available, the next interface refresh retries the request.
   *
   * @param {string} multicastAddress - The additional multicast address to join.
   * @returns {boolean} True when the group was joined on at least one interface.
   */
  joinGroup(multicastAddress: string): boolean {
    let joined = this.additionalGroups.get(multicastAddress);
    if (!joined) {
      joined = new Set<string>();
      this.additionalGroups.set(multicastAddress, joined);
    }
    for (const membershipInterface of this.joinedInterfacesAddress) {
      if (joined.has(membershipInterface)) continue;
      try {
        this.socket.addMembership(multicastAddress, membershipInterface);
        joined.add(membershipInterface);
        this.log.debug(`Dgram multicast socket joined multicast group ${BLUE}${multicastAddress}${db} on interface ${YELLOW}${membershipInterface}${db}`);
      } catch (error) {
        this.log.debug(
          `Dgram multicast socket failed to join multicast group ${BLUE}${multicastAddress}${db} on interface ${RED}${membershipInterface}${db}: ${getErrorMessage(error)}`,
        );
      }
    }
    return joined.size > 0;
  }

  /**
   * Leaves a multicast group joined with joinGroup.
   *
   * @param {string} multicastAddress - The multicast address to leave.
   */
  leaveGroup(multicastAddress: string): void {
    this.additionalGroups.delete(multicastAddress);
    for (const membershipInterface of this.joinedInterfacesAddress) this.dropMembership(multicastAddress, membershipInterface);
  }

  /** Refreshes multicast memberships and the outgoing interface from one OS snapshot. */
  protected refreshOsInterfaces(): void {
    // Collect current addresses using the same IPv6 zone suffixes used when joining.
    let osInterfaces: ReturnType<typeof os.networkInterfaces>;
    try {
      osInterfaces = os.networkInterfaces();
    } catch (error) {
      // Keep the current memberships and outgoing interface until the next refresh.
      this.log.warn(`Dgram multicast socket failed to read OS network interfaces: ${getErrorMessage(error)}`);
      return;
    }

    const addresses = new Set<string>();
    let replacement: string | undefined;
    for (const [name, interfaces] of Object.entries(osInterfaces)) {
      for (const iface of interfaces ?? []) {
        const zone = iface.family === 'IPv6' && iface.scopeid !== undefined ? interfaceZone(name, iface.scopeid) : '';
        // An IPv4 address that moved needs both a new membership and a new outgoing selection.
        const previousName = this.ipv4InterfaceNames.get(iface.address);
        if (!previousName || previousName === name) addresses.add(iface.address + zone);
        // Outgoing IPv6 interfaces can be specified by address or by zone alone.
        if (zone) {
          addresses.add(iface.address);
          addresses.add('::' + zone);
        }

        // Remember the first eligible external interface in case the current one disappears, but prefer the selected IPv4 address if it only moved.
        if (iface.internal || (this.interfaceName ? name !== this.interfaceName : this.excludedInterfaceNamePattern.test(name))) continue;
        if (this.socketType === 'udp4' && iface.family === 'IPv4' && (!replacement || iface.address === this.selectedOutgoingMulticastInterface)) replacement = iface.address;
        if (this.socketType === 'udp6' && iface.family === 'IPv6' && iface.scopeid && !replacement) replacement = '::' + zone;
      }
    }

    // Forget stale addresses even if the OS has already dropped the membership.
    this.joinedInterfacesAddress = this.joinedInterfacesAddress.filter((membershipInterface) => {
      if (addresses.has(membershipInterface)) return true;
      this.dropInterfaceMembership(membershipInterface);
      return false;
    });

    // Apply the startup selection rules to join any eligible addresses still missing.
    this.joinOsInterfaces(osInterfaces);

    // Keep a working selection. Retry on the next refresh if no replacement can be applied.
    if (this.selectedOutgoingMulticastInterface && addresses.has(this.selectedOutgoingMulticastInterface)) return;
    this.selectedOutgoingMulticastInterface = undefined;
    if (!replacement) return;
    try {
      this.socket.setMulticastInterface(replacement);
      this.selectedOutgoingMulticastInterface = replacement;
      this.log.debug(`Dgram multicast socket multicastInterface set to ${BLUE}${replacement}${db}`);
    } catch (error) {
      this.log.debug(`Dgram multicast socket failed to set multicastInterface to ${RED}${replacement}${db}: ${getErrorMessage(error)}`);
    }
  }

  /**
   * Attempts to drop the multicast membership even if the interface has disappeared.
   *
   * @param {string} membershipInterface - The joined interface address.
   */
  private dropInterfaceMembership(membershipInterface: string): void {
    this.dropMembership(this.multicastAddress, membershipInterface);
    for (const [group, joined] of this.additionalGroups) {
      if (joined.delete(membershipInterface)) this.dropMembership(group, membershipInterface);
    }
  }

  /**
   * Drops one membership, tolerating interfaces already removed by the OS.
   *
   * @param {string} multicastAddress - The multicast group.
   * @param {string} membershipInterface - The joined interface address.
   */
  private dropMembership(multicastAddress: string, membershipInterface: string): void {
    try {
      this.socket.dropMembership(multicastAddress, membershipInterface);
      this.log.debug(`Dgram multicast socket dropped multicast group ${BLUE}${multicastAddress}${db} on interface ${YELLOW}${membershipInterface}${db}`);
    } catch (error) {
      this.log.debug(
        `Dgram multicast socket failed to drop multicast group ${BLUE}${multicastAddress}${db} on interface ${RED}${membershipInterface}${db}: ${getErrorMessage(error)}`,
      );
    }
  }

  /** Stops periodic interface refreshes. */
  private clearOsInterfacesRefreshTimer(): void {
    clearInterval(this.osInterfacesRefreshTimer);
    this.osInterfacesRefreshTimer = undefined;
  }

  /**
   * Stops the dgram multicast socket.
   */
  stop(): void {
    this.clearOsInterfacesRefreshTimer();
    this.log.debug('Stopping dgram multicast socket...');
    for (const membershipInterface of this.joinedInterfacesAddress) {
      this.dropInterfaceMembership(membershipInterface);
    }
    this.joinedInterfacesAddress = [];
    this.additionalGroups.clear();
    this.socket.close();
    this.log.debug('Stopped dgram multicast socket.');
  }
}
