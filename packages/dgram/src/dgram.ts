/**
 * @file packages/dgram/src/dgram.ts
 * @description This file contains the class Dgram.
 * @author Luca Liguori
 * @created 2025-03-22
 * @version 1.1.1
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

/* oxlint-disable no-param-reassign */

// Node.js imports
import dgram, { type SocketType } from 'node:dgram';
import EventEmitter from 'node:events';
import { type AddressInfo, BlockList } from 'node:net';
import os from 'node:os';

// @matterbridge
import { hasParameter } from '@matterbridge/utils/cli';
import { getErrorMessage } from '@matterbridge/utils/error';
// AnsiLogger imports
import { AnsiLogger, BLUE, db, idn, LogLevel, nf, rs, TimestampFormat } from 'node-ansi-logger';

/**
 * Represents the Dgram events.
 */
export interface DgramEvents {
  error: [error: Error];
  close: [];
  connect: [];
  message: [msg: Buffer, rinfo: dgram.RemoteInfo];
  listening: [address: AddressInfo];
  sent: [msg: Buffer, serverAddress: string, serverPort: number];
  ready: [address: AddressInfo];
  bound: [address: AddressInfo];
}

/**
 * This class implements a dgram socket.
 * Socket lifecycle messages are logged at debug level; per-packet traffic messages only in verbose mode.
 */
export class Dgram extends EventEmitter<DgramEvents> {
  /** Whether per-packet traffic messages are logged. Enabled by the `-v` or `--verbose` command line parameter. */
  verbose = hasParameter('v') || hasParameter('verbose');
  /** Whether the logger runs at debug level. Enabled by the `-d`, `--debug`, `-v` or `--verbose` command line parameter. */
  debug = hasParameter('d') || hasParameter('debug') || hasParameter('v') || hasParameter('verbose');
  /** Whether the logger runs at notice level. Enabled by the `-s` or `--silent` command line parameter. Ignored when debug is enabled. */
  silent = hasParameter('s') || hasParameter('silent');
  /** The logger of this socket, named after the socket. */
  log: AnsiLogger;
  /** The underlying Node.js dgram socket. */
  socket: dgram.Socket;
  /** Whether the socket is bound. Set on 'listening' and cleared on 'close'. */
  bound = false;
  /** The type of the socket: 'udp4' or 'udp6'. */
  socketType: SocketType;
  /** The name of the network interface to use. Undefined means any interface. */
  interfaceName?: string;
  /** The address of the network interface to use. Undefined means any address. */
  interfaceAddress?: string;
  /** The netmask of the interface address. Set by subclasses that need it (e.g. Unicast). */
  interfaceNetmask?: string;
  /** The pattern of the interface names (VPN, virtual, container and Apple-internal interfaces) skipped when no interface name is given. */
  excludedInterfaceNamePattern =
    /(tailscale|wireguard|wintun|openvpn|\bwg\d*\b|\btun\d*\b|\btap\d*\b|\butun\d*\b|zerotier|hamachi|hyper-?v|v\s*ethernet|wsl|default switch|vmware|vmnet|vbox|virtualbox|virbr|docker|podman|\bveth\b|\bbr-\b|cni|kube|flannel|calico|teredo|isatap|\bawdl\d*\b|\bllw\d*\b|\banpi\d*\b|\bbridge1\d\d\b)/i;

  /**
   * Creates an instance of Dgram.
   *
   * @param {string} name - The name of the socket.
   * @param {SocketType} socketType - The type of the socket (IPv4 or IPv6).
   * @param {boolean | undefined} reuseAddr - Whether to allow address reuse. Defaults to true.
   * @param {string} [interfaceName] - The name of the network interface to bind to.
   * @param {string} [interfaceAddress] - The address of the network interface to bind to.
   */
  constructor(name: string, socketType: SocketType, reuseAddr: boolean | undefined = true, interfaceName?: string, interfaceAddress?: string) {
    super();
    this.log = new AnsiLogger({
      logName: name,
      logTimestampFormat: TimestampFormat.TIME_MILLIS,
      logLevel: this.debug ? LogLevel.DEBUG : this.silent ? LogLevel.NOTICE : LogLevel.INFO,
    });
    this.socket = dgram.createSocket({ type: socketType, reuseAddr });
    this.socketType = socketType;
    this.interfaceName = interfaceName;
    this.interfaceAddress = interfaceAddress;
    this.log.debug(
      `Created socket of type ${BLUE}${socketType}${db} on interface ${BLUE}${interfaceName ?? 'any'}${db} with address ${BLUE}${interfaceAddress ?? 'any'}${db} reuseAddr=${BLUE}${reuseAddr}${db}`,
    );

    this.socket.on('error', (error) => {
      this.log.debug(`Socket error: ${getErrorMessage(error)}`);
      if (this.listenerCount('error') > 0) this.emit('error', error);
      this.onError(error);
    });

    this.socket.on('close', () => {
      this.log.debug('Socket closed');
      this.bound = false;
      this.emit('close');
      this.onClose();
    });

    this.socket.on('connect', () => {
      this.log.debug('Socket connected');
      this.emit('connect');
      this.onConnect();
    });

    this.socket.on('message', (msg, rinfo) => {
      if (this.verbose) this.log.debug(`Socket received ${BLUE}${msg.length}${db} bytes from ${BLUE}${rinfo.family}${db} ${BLUE}${rinfo.address}${db}:${BLUE}${rinfo.port}${db}`);
      this.emit('message', msg, rinfo);
      this.onMessage(msg, rinfo);
    });

    this.socket.on('listening', () => {
      this.bound = true;
      const address = this.socket.address();
      this.log.debug(`Socket listening on ${BLUE}${address.family}${db} ${BLUE}${address.address}${db}:${BLUE}${address.port}${db}`);
      this.emit('listening', address);
      this.onListening(address);
    });
  }

  /**
   * Sends a message to the specified server.
   *
   * @param {Buffer} msg - The message buffer to send.
   * @param {string} serverAddress - The IPv4 address of the destination server.
   * @param {number} serverPort - The port of the destination server.
   * @param {(error: Error | null) => void} [callback] - Optional callback invoked with the send result, before the 'sent' event. A send error is passed to the callback instead of the 'error' event.
   */
  send(msg: Buffer, serverAddress: string, serverPort: number, callback?: (error: Error | null) => void): void {
    this.socket.send(msg, 0, msg.length, serverPort, serverAddress, (error: Error | null) => {
      callback?.(error);
      if (error) {
        this.log.error(`Socket failed to send a message: ${getErrorMessage(error)}`);
        // With a callback the caller handles the error; without one, emit only if a listener is attached.
        if (!callback && this.listenerCount('error') > 0) this.emit('error', error);
        this.onError(error);
      } else {
        if (this.verbose) this.log.debug(`Socket sent ${BLUE}${msg.length}${db} bytes to ${BLUE}${serverAddress}${db}:${BLUE}${serverPort}${db}`);
        this.emit('sent', msg, serverAddress, serverPort);
        this.onSent(msg, serverAddress, serverPort);
      }
    });
  }

  /**
   * Handles socket errors.
   *
   * @param {Error} error - Error instance.
   */
  onError(error: Error): void {
    this.log.error(`Socket error: ${getErrorMessage(error)}`);
  }

  /** Handles socket close. */
  onClose(): void {
    this.log.debug(`Socket closed`);
  }

  /** Handles socket connect. */
  onConnect(): void {
    this.log.debug(`Socket connected`);
  }

  /**
   * Called when a message has been sent.
   *
   * @param {Buffer} msg - Sent message.
   * @param {string} serverAddress - Destination address.
   * @param {number} serverPort - Destination port.
   */
  onSent(msg: Buffer, serverAddress: string, serverPort: number): void {
    if (this.verbose) this.log.debug(`Socket sent ${BLUE}${msg.length}${db} bytes to ${BLUE}${serverAddress}${db}:${BLUE}${serverPort}${db}`);
  }

  /**
   * Called when a message is received.
   *
   * @param {Buffer} msg - Received message.
   * @param {dgram.RemoteInfo} rinfo - Sender address information.
   */
  onMessage(msg: Buffer, rinfo: dgram.RemoteInfo): void {
    if (this.verbose) this.log.debug(`Socket received ${BLUE}${msg.length}${nf} bytes from ${BLUE}${rinfo.family}${nf} ${BLUE}${rinfo.address}${nf}:${BLUE}${rinfo.port}${nf}`);
  }

  /**
   * Called when the socket starts listening.
   *
   * @param {AddressInfo} address - Bound address information.
   */
  onListening(address: AddressInfo): void {
    this.log.debug(`Socket listening on ${BLUE}${address.family}${nf} ${BLUE}${address.address}${nf}:${BLUE}${address.port}${nf}`);
    this.onReady(address);
  }

  /**
   * Called when the socket is ready.
   *
   * @param {AddressInfo} address - Bound address information.
   */
  onReady(address: AddressInfo): void {
    this.log.debug(`Socket ready on ${BLUE}${address.family}${nf} ${BLUE}${address.address}${nf}:${BLUE}${address.port}${nf}`);
    this.emit('ready', address);
  }

  /**
   * Retrieves the IPv4 address of the specified network interface or the first external non-excluded IPv4 interface if no interface is specified.
   * Throws an error if no suitable interface or address is found.
   *
   * @param {string} networkInterface - The name of the network interface to retrieve the IPv4 address from. If not specified, the first external IPv4 interface will be used.
   * @returns {string | undefined} The IPv4 address of the specified network interface or the first external non-excluded IPv4 interface.
   * @throws {Error} if no suitable interface or address is found.
   */
  getIpv4InterfaceAddress(networkInterface?: string): string | undefined {
    // Normalize the interface name: treat an empty string as undefined.
    if (networkInterface === '') networkInterface = undefined;

    const interfaces = os.networkInterfaces();

    // If a specific interface is provided but not found, warn and fall back.
    if (networkInterface && !interfaces[networkInterface]) {
      this.log.warn(`Interface "${networkInterface}" not found. Using first external IPv4 interface.`);
      networkInterface = undefined;
    }

    // If no interface was specified or the provided one doesn't exist, find the first external IPv4 interface.
    if (!networkInterface) {
      for (const [interfaceName, interfaceDetails] of Object.entries(interfaces)) {
        if (!networkInterface && this.excludedInterfaceNamePattern.test(interfaceName)) continue;
        if (!interfaceDetails) continue;
        // Check if at least one external IPv4 address exists on this interface.
        for (const detail of interfaceDetails) {
          if (detail.family === 'IPv4' && !detail.internal) {
            networkInterface = interfaceName;
            break;
          }
        }
        if (networkInterface) break;
      }
    }
    if (!networkInterface) {
      throw new Error(`Didn't find an external IPv4 network interface`);
    }

    // Select the first external IPv4 address from the interface.
    const addresses = interfaces[networkInterface];
    const ipv4Address = addresses?.find((addr) => addr.family === 'IPv4' && !addr.internal);
    if (!ipv4Address) {
      throw new Error(`Interface ${networkInterface} does not have an external IPv4 address`);
    }

    return ipv4Address.address;
  }

  /**
   * Retrieves the IPv6 address of the specified network interface or the first external non-excluded IPv6 interface if no interface is specified.
   * Throws an error if no suitable interface or address is found.
   *
   * @param {string} [networkInterface] - The name of the network interface to retrieve the IPv6 address from. If not specified, the first external IPv6 interface will be used.
   * @returns {string | undefined} The IPv6 address of the specified network interface or the first external non-excluded IPv6 interface.
   * @throws {Error} If no suitable interface or address is found.
   */
  getIpv6InterfaceAddress(networkInterface?: string): string | undefined {
    // Normalize the interface name: treat an empty string as undefined.
    if (networkInterface === '') networkInterface = undefined;

    const interfaces = os.networkInterfaces();

    // If a specific interface is provided, verify it exists. Otherwise, warn and use the first external IPv6 interface.
    if (networkInterface && !interfaces[networkInterface]) {
      this.log.warn(`Interface "${networkInterface}" not found. Using first external IPv6 interface.`);
      networkInterface = undefined;
    }

    // If no network interface was specified, search for the first external IPv6 interface.
    if (!networkInterface) {
      for (const [interfaceName, interfaceDetails] of Object.entries(interfaces)) {
        if (!networkInterface && this.excludedInterfaceNamePattern.test(interfaceName)) continue;
        if (!interfaceDetails) continue;
        for (const detail of interfaceDetails) {
          if (detail.family === 'IPv6' && !detail.internal) {
            networkInterface = interfaceName;
            break;
          }
        }
        if (networkInterface) break;
      }
    }
    if (!networkInterface) {
      throw new Error(`Didn't find an external IPv6 network interface`);
    }

    const addresses = interfaces[networkInterface];

    // Try to find a link-local address and use scopeid
    const linkLocalAddress = addresses?.find((addr) => addr.family === 'IPv6' && !addr.internal && addr.address.startsWith('fe80'));
    if (linkLocalAddress) {
      this.log.debug('Found IPv6 link-local address');
      return linkLocalAddress.scopeid ? linkLocalAddress.address + interfaceZone(networkInterface, linkLocalAddress.scopeid) : linkLocalAddress.address;
    }
    this.log.debug('No IPv6 link-local address found');

    // Try to find a unique local unicast address
    const ulaAddress = addresses?.find((addr) => addr.family === 'IPv6' && !addr.internal && addr.address.startsWith('fd') && addr.netmask === 'ffff:ffff:ffff:ffff::');
    if (ulaAddress) {
      this.log.debug('Found IPv6 Unique Local Addresses (ULA) unicast address');
      return ulaAddress.address;
    }
    this.log.debug('No IPv6 Unique Local Addresses (ULA) unicast address found');

    // Try to find a unique local address
    const uniqueLocalAddress = addresses?.find((addr) => addr.family === 'IPv6' && !addr.internal && addr.address.startsWith('fd'));
    if (uniqueLocalAddress) {
      this.log.debug('Found IPv6 Unique Local Addresses (ULA) address');
      return uniqueLocalAddress.address;
    }
    this.log.debug('No IPv6 Unique Local Addresses (ULA) address found');

    throw new Error(`Interface ${networkInterface} does not have a suitable external IPv6 address`);
  }

  /**
   * Retrieves the names of all available network interfaces.
   *
   * @returns {string[]} An array of network interface names.
   */
  getInterfacesNames(): string[] {
    const interfaces = os.networkInterfaces();
    const interfaceNames: string[] = [];
    for (const name in interfaces) {
      if (interfaces[name]) {
        interfaceNames.push(name);
      }
    }
    return interfaceNames;
  }

  /**
   *  Retrieves the scope ID of the first found IPv6 address on the specified network interface or on any non-excluded interface if none is specified.
   *
   * @param {string} [interfaceName] - The name of the network interface. If not provided, the first found IPv6 address will be used.
   * @returns {string} The scope ID of the first found IPv6 address or an empty string.
   */
  getIpv6ScopeId(interfaceName?: string): string {
    const interfaces = os.networkInterfaces();
    for (const name in interfaces) {
      if (interfaceName && name !== interfaceName) continue;
      if (!interfaceName && this.excludedInterfaceNamePattern.test(name)) continue;
      const iface = interfaces[name];
      if (iface) {
        const scopeid = iface.find((addr) => addr.family === 'IPv6' && !addr.internal && addr.scopeid)?.scopeid;
        if (scopeid) return interfaceZone(name, scopeid);
      }
    }
    return '';
  }

  /**
   * Retrieves the interface name from the scope id of an IPv6 address.
   *
   * @param {number} scopeId - The scope id of the IPv6 address.
   * @returns {string | undefined} The interface name or undefined if not found.
   */
  getInterfaceNameFromScopeId(scopeId: number): string | undefined {
    const nets = os.networkInterfaces();
    for (const ifaceName in nets) {
      const addresses = nets[ifaceName] ?? [];
      for (const addr of addresses) {
        // Check for IPv6 addresses with a matching scope id.
        if (addr.family === 'IPv6' && addr.scopeid === scopeId) {
          return ifaceName;
        }
      }
    }
    return undefined;
  }

  /**
   * Retrieves the netmask of the specified interface address.
   *
   * @param {string} interfaceAddress - The interface address for which to retrieve the netmask.
   * @returns {string | undefined} The netmask of the specified interface address or undefined if not found.
   */
  getNetmask(interfaceAddress: string): string | undefined {
    // Remove zone index if present (e.g. for IPv6 "fe80::1%eth0")
    const noZoneAddress = interfaceAddress.includes('%') ? interfaceAddress.split('%')[0] : interfaceAddress;

    // Iterate over all interfaces.
    const nets = os.networkInterfaces();
    for (const ifaceName in nets) {
      const ifaceAddresses = nets[ifaceName];
      if (!ifaceAddresses) continue;
      for (const addr of ifaceAddresses) {
        if (addr.address === noZoneAddress) {
          return addr.netmask;
        }
      }
    }
    return undefined;
  }

  /**
   * Computes the broadcast address given an IPv4 address and netmask.
   *
   * @param {string | undefined} [ipAddress] - The IPv4 address e.g. "192.168.1.20"
   * @param {string | undefined} [netmask] - The IPv4 netmask e.g. "255.255.255.0"
   * @returns {string | undefined} The computed broadcast address, e.g. "192.168.1.255"
   */
  getIpv4BroadcastAddress(ipAddress: string | undefined, netmask: string | undefined): string | undefined {
    if (!ipAddress || !netmask) {
      return undefined;
    }
    const ipParts = ipAddress.split('.').map(Number);
    const maskParts = netmask.split('.').map(Number);
    // oxlint-disable-next-line no-bitwise
    const broadcastParts = ipParts.map((octet, i) => (octet & maskParts[i]) | (255 - maskParts[i]));
    return broadcastParts.join('.');
  }

  /**
   * Returns the broadcast IPv6 address.
   *
   * @returns {string} The broadcast IPv6 address, e.g. "ff02::1"
   */
  getIpv6BroadcastAddress(): string {
    return 'ff02::1';
  }

  /**
   * Logs all available network interfaces and their details.
   */
  listNetworkInterfaces(): void {
    const interfaces = os.networkInterfaces();
    for (const [name, addresses] of Object.entries(interfaces)) {
      if (!addresses) continue;
      this.log.debug(`Interface: ${idn}${name}${rs}${db}`);
      for (const address of addresses) {
        this.log.debug(
          // oxlint-disable-next-line unicorn/no-negated-condition
          `- address ${BLUE}${address.address}${db} netmask ${BLUE}${address.netmask}${db} ${address.mac ? 'MAC: ' + BLUE + address.mac + db : ''} type: ${BLUE}${address.family}${db} ${BLUE}${address.internal ? 'internal' : 'external'}${db} ${address.scopeid !== undefined ? 'scopeid: ' + BLUE + address.scopeid + db : ''} cidr: ${BLUE}${address.cidr}${db}`,
        );
      }
    }
  }
}

/**
 * Returns true when an IPv6 address is link-local (`fe80::/10`).
 *
 * @param {string} address - The address.
 * @returns {boolean} True if link-local.
 */
export function isLinkLocalIpv6(address: string): boolean {
  return /^fe[89ab][0-9a-f]:/i.test(address);
}

/**
 * Returns the zone of an interface for a scoped IPv6 address (RFC 4007 § 11): the interface name, or the interface index on Windows.
 *
 * @param {string} name - The interface name.
 * @param {number} scopeid - The scope id of an IPv6 address of the interface.
 * @returns {string} The zone with its `%`, e.g. `%en0` or `%7`.
 */
export function interfaceZone(name: string, scopeid: number): string {
  return `%${process.platform === 'win32' ? scopeid : name}`;
}

/**
 * Returns the zone of the interface a packet was received on, for the link-local IPv6 addresses it carries (RFC 4007 § 11):
 * the zone of a link-local sender as Node.js reports it, else the given interface, else the only local interface whose subnet holds the sender.
 * The zone is the interface name, or the interface index on Windows.
 *
 * @param {string} source - The sender address of the packet, e.g. `fe80::1%en0` or `192.168.1.10`.
 * @param {string} [interfaceName] - The interface the socket is bound to, or undefined for all.
 * @returns {string | undefined} The zone with its `%`, e.g. `%en0`, or undefined when the interface cannot be determined.
 */
export function receivingZone(source: string, interfaceName?: string): string | undefined {
  const separator = source.indexOf('%');
  if (separator !== -1) return source.slice(separator);
  const interfaces = os.networkInterfaces();
  const names =
    interfaceName === undefined
      ? Object.entries(interfaces)
          .filter(([, infos]) => (infos ?? []).some((info) => !info.internal && onSubnet(source, info)))
          .map(([name]) => name)
      : [interfaceName];
  if (names.length !== 1) return undefined; // No interface, or more than one: the link cannot be told
  if (process.platform !== 'win32') return interfaceZone(names[0], 0); // The interface index is needed on Windows only
  const scopeId = interfaces[names[0]]?.find((info) => info.family === 'IPv6' && info.scopeid)?.scopeid;
  return scopeId === undefined ? undefined : interfaceZone(names[0], scopeId);
}

/**
 * Returns true when an address is in the subnet of a local interface address of the same family.
 *
 * @param {string} address - The address, without zone.
 * @param {os.NetworkInterfaceInfo} info - The local interface address.
 * @returns {boolean} True if on the subnet, false also when the address is not valid.
 */
export function onSubnet(address: string, info: os.NetworkInterfaceInfo): boolean {
  const family = address.includes(':') ? 'ipv6' : 'ipv4';
  if (!info.cidr || family !== info.family.toLowerCase()) return false;
  const subnet = new BlockList();
  subnet.addSubnet(info.address.split('%')[0], Number(info.cidr.split('/')[1]), family);
  return subnet.check(address, family);
}
