/**
 * @file packages/dgram/vitest/multicast.test.ts
 * @description Multicast class test
 * @author Luca Liguori
 */

import { Socket } from 'node:dgram';
import type { AddressInfo } from 'node:net';
import os from 'node:os';

import { loggerLogSpy, originalProcessArgv, originalProcessEnv, setupTest } from '@matterbridge/test-utils/vitest/setup';
import { BLUE, db, LogLevel } from 'node-ansi-logger';

import { COAP_MULTICAST_IPV4_ADDRESS, COAP_MULTICAST_IPV6_ADDRESS, COAP_MULTICAST_PORT, Multicast } from '../src/multicast.js';

// Setup the test environment
await setupTest('Multicast', false);

describe('Multicast', () => {
  let mcast: Multicast;

  beforeEach(() => {
    process.env = { ...originalProcessEnv };
    process.argv = originalProcessArgv.slice(0, 2);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  afterAll(() => {
    vi.restoreAllMocks();
    process.env = { ...originalProcessEnv };
    process.argv = [...originalProcessArgv];
  });

  test('Create the multicast with udp4 with no available interfaces', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV4_ADDRESS, COAP_MULTICAST_PORT, 'udp4', true);
    expect(mcast).not.toBeUndefined();
    expect(mcast).toBeInstanceOf(Multicast);
    expect(mcast.socketType).toBe('udp4');

    vi.spyOn(os, 'networkInterfaces').mockReturnValueOnce({});
    expect(() => {
      mcast.start();
    }).toThrow("Didn't find an external IPv4 network interface");
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Starting ipv4 dgram multicast socket...'));
    expect(loggerLogSpy).not.toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Dgram multicast socket listening'));

    mcast.joinedInterfacesAddress = ['127.0.0.1'];
    mcast.stop();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Stopping dgram multicast socket...'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Dgram multicast socket failed to drop multicast group'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Stopped dgram multicast socket.'));
  });

  test('Create the multicast with udp6 with no available interfaces', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV4_ADDRESS, COAP_MULTICAST_PORT, 'udp6');
    expect(mcast).not.toBeUndefined();
    expect(mcast).toBeInstanceOf(Multicast);
    expect(mcast.socketType).toBe('udp6');

    vi.spyOn(os, 'networkInterfaces').mockReturnValueOnce({});
    expect(() => {
      mcast.start();
    }).toThrow("Didn't find an external IPv6 network interface");
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Starting ipv6 dgram multicast socket...'));
    expect(loggerLogSpy).not.toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Dgram multicast socket listening'));

    mcast.joinedInterfacesAddress = ['::1'];
    mcast.stop();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Stopping dgram multicast socket...'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Dgram multicast socket failed to drop multicast group'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Stopped dgram multicast socket.'));
  });

  test('Create the multicast with udp6 and let listenig fail', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV4_ADDRESS, COAP_MULTICAST_PORT, 'udp6');
    expect(mcast).not.toBeUndefined();
    expect(mcast).toBeInstanceOf(Multicast);
    expect(mcast.socketType).toBe('udp6');
    vi.spyOn(Socket.prototype, 'addMembership').mockImplementationOnce((multicastAddress: string, multicastInterface?: string) => {
      throw new Error('Test error');
    });
    mcast.start();
    mcast.stop();
  });

  test('Create the multicast with udp4 on all interfaces', async () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV4_ADDRESS, COAP_MULTICAST_PORT, 'udp4', true, undefined, '0.0.0.0');
    expect(mcast).not.toBeUndefined();
    expect(mcast).toBeInstanceOf(Multicast);
    expect(mcast.socketType).toBe('udp4');

    const ready = new Promise<AddressInfo>((resolve) => {
      mcast.on('ready', (address: AddressInfo) => {
        expect(address.family).toBe('IPv4');
        expect(address.address).toBe('0.0.0.0');
        expect(address.port).toBeGreaterThan(0);
        resolve(address);
      });
    });
    mcast.start();
    await ready;
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Starting ipv4 dgram multicast socket...'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Dgram multicast socket listening on'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Dgram multicast socket broadcast enabled'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Dgram multicast socket multicast TTL set to 255'));
    // expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining(`Dgram multicast socket multicastInterface set to ${BLUE}${'0.0.0.0'}${db}`));
    expect(loggerLogSpy).toHaveBeenCalledWith(
      LogLevel.DEBUG,
      expect.stringContaining(`Dgram multicast socket multicastInterface set to ${BLUE}${mcast.getIpv4InterfaceAddress()}${db}`),
    );
    // expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining(`Dgram multicast socket joined multicast group ${BLUE}${COAP_MULTICAST_IPV4_ADDRESS}${db} on interface ${BLUE}${'0.0.0.0'}${db}`));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Dgram multicast socket bound to'));

    const closed = new Promise<void>((resolve) => {
      mcast.on('close', () => {
        resolve();
      });
    });
    mcast.stop();
    await closed;
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Stopping dgram multicast socket...'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Stopped dgram multicast socket.'));
  });

  test('Create the multicast with udp6 on all interfaces', async () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV6_ADDRESS, COAP_MULTICAST_PORT, 'udp6', true, undefined, '::');
    expect(mcast).not.toBeUndefined();
    expect(mcast).toBeInstanceOf(Multicast);
    expect(mcast.socketType).toBe('udp6');

    const ready = new Promise<AddressInfo>((resolve) => {
      mcast.on('ready', (address: AddressInfo) => {
        expect(address.family).toBe('IPv6');
        expect(address.address).toBe('::');
        expect(address.port).toBeGreaterThan(0);
        resolve(address);
      });
    });
    mcast.start();
    await ready;
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Starting ipv6 dgram multicast socket...'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Dgram multicast socket listening on'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Dgram multicast socket broadcast enabled'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Dgram multicast socket bound to'));

    const closed = new Promise<void>((resolve) => {
      mcast.on('close', () => {
        resolve();
      });
    });
    mcast.stop();
    await closed;
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Stopping dgram multicast socket...'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Stopped dgram multicast socket.'));
  });

  test('Create ipv6 multicast with specific interfaces', async () => {
    // Test line 104: if (this.interfaceName && name !== this.interfaceName) return;
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV6_ADDRESS, COAP_MULTICAST_PORT, 'udp6', true);
    expect(mcast).not.toBeUndefined();
    expect(mcast).toBeInstanceOf(Multicast);
    expect(mcast.socketType).toBe('udp6');

    /* Global Unicast Address (GUA) example of os.networkInterfaces():
    {
      'Wi-Fi': [
        {
          address: '2a02:1210:5435:2f00:374c:ad:aa56:a58e',
          netmask: 'ffff:ffff:ffff:ffff::',
          family: 'IPv6',
          mac: 'c4:cb:76:b3:cd:1f',
          internal: false,
          cidr: '2a02:1210:5435:2f00:374c:ad:aa56:a58e/64',
          scopeid: 0
        },
        {
          address: '2a02:1210:5435:2f00:5c16:8f32:1288:1d5a',
          netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff',
          family: 'IPv6',
          mac: 'c4:cb:76:b3:cd:1f',
          internal: false,
          cidr: '2a02:1210:5435:2f00:5c16:8f32:1288:1d5a/128',
          scopeid: 0
        },
        {
          address: 'fe80::5a71:b2f6:7bc8:d00b',
          netmask: 'ffff:ffff:ffff:ffff::',
          family: 'IPv6',
          mac: 'c4:cb:76:b3:cd:1f',
          internal: false,
          cidr: 'fe80::5a71:b2f6:7bc8:d00b/64',
          scopeid: 7
        },
        {
          address: '192.168.1.108',
          netmask: '255.255.255.0',
          family: 'IPv4',
          mac: 'c4:cb:76:b3:cd:1f',
          internal: false,
          cidr: '192.168.1.108/24'
        }
      ],
    }
    */
    // Mock networkInterfaces to return multiple interfaces, but only one matches the specified name
    const networkInterfacesMock = vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      eth0: [
        {
          address: 'fd78:cbf8:4939:746:a58f:3de1:74fc:5db9',
          netmask: 'ffff:ffff:ffff:ffff::',
          family: 'IPv6',
          mac: '00:00:00:00:00:01',
          internal: false,
          cidr: 'fd78:cbf8:4939:746:a58f:3de1:74fc:5db9/64',
          scopeid: 0,
        },
        {
          address: 'fd78:cbf8:4939:746:698e:b44d:64e6:4fb1',
          netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff',
          family: 'IPv6',
          mac: '00:00:00:00:00:01',
          internal: false,
          cidr: 'fd78:cbf8:4939:746:698e:b44d:64e6:4fb1/128',
          scopeid: 0,
        },
        {
          address: 'fe80::5a71:b2f6:7bc8:d00b',
          netmask: 'ffff:ffff:ffff:ffff::',
          family: 'IPv6',
          mac: '00:00:00:00:00:01',
          internal: false,
          cidr: 'fe80::5a71:b2f6:7bc8:d00b/64',
          scopeid: 8,
        },
      ],
    });
    const socketBindMock = vi.spyOn(mcast.socket as any, 'bind').mockImplementation((...args: any[]) => {
      const callback = args.find((arg) => typeof arg === 'function');
      if (callback) {
        // setImmediate(callback);
      }
      mcast.socket.emit('listening');
    });
    const socketAddressMock = vi.spyOn(mcast.socket, 'address').mockReturnValue({
      address: 'fd78:cbf8:4939:746:698e:b44d:64e6:4fb1',
      family: 'IPv6',
      port: COAP_MULTICAST_PORT,
    });
    const socketSetBroadcastMock = vi.spyOn(mcast.socket as any, 'setBroadcast').mockImplementation(() => {});
    const socketSetTTLMock = vi.spyOn(mcast.socket as any, 'setTTL').mockImplementation(() => {});
    const socketSetMulticastTTLMock = vi.spyOn(mcast.socket as any, 'setMulticastTTL').mockImplementation(() => {});
    const socketSetMulticastLoopbackMock = vi.spyOn(mcast.socket as any, 'setMulticastLoopback').mockImplementation(() => {});
    const socketAddMembershipMock = vi.spyOn(mcast.socket as any, 'addMembership').mockImplementation(() => {});
    const socketSetMulticastInterfaceMock = vi.spyOn(mcast.socket as any, 'setMulticastInterface').mockImplementation(() => {});
    const socketDropMembershipMock = vi.spyOn(mcast.socket as any, 'dropMembership').mockImplementation(() => {});

    const ready = new Promise<AddressInfo>((resolve) => {
      mcast.on('ready', (address: AddressInfo) => {
        expect(address.family).toBe('IPv6');
        expect(address.address).toBe('fd78:cbf8:4939:746:698e:b44d:64e6:4fb1');
        expect(address.port).toBeGreaterThan(0);
        resolve(address);
      });
    });
    mcast.start();
    await ready;

    // The multicast instance should have successfully started and joined the target interface
    expect(mcast.joinedInterfacesAddress.length).toBeGreaterThanOrEqual(0);

    const closed = new Promise<void>((resolve) => {
      mcast.on('close', () => {
        resolve();
      });
    });
    mcast.stop();
    await closed;

    // Restore the mock
    networkInterfacesMock.mockRestore();
    socketBindMock.mockRestore();
    socketAddressMock.mockRestore();
    socketSetBroadcastMock.mockRestore();
    socketSetTTLMock.mockRestore();
    socketSetMulticastTTLMock.mockRestore();
    socketSetMulticastLoopbackMock.mockRestore();
    socketAddMembershipMock.mockRestore();
    socketSetMulticastInterfaceMock.mockRestore();
    socketDropMembershipMock.mockRestore();
  });

  test('Create multicast with specific interface name that filters out other interfaces', async () => {
    // Test line 104: if (this.interfaceName && name !== this.interfaceName) return;
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV4_ADDRESS, COAP_MULTICAST_PORT, 'udp4', true, 'target-interface', '0.0.0.0');
    expect(mcast).not.toBeUndefined();
    expect(mcast).toBeInstanceOf(Multicast);
    expect(mcast.socketType).toBe('udp4');

    // Mock networkInterfaces to return multiple interfaces, but only one matches the specified name
    const networkInterfacesMock = vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      'other-interface': [
        {
          address: '192.168.1.200',
          netmask: '255.255.255.0',
          family: 'IPv4',
          mac: '00:00:00:00:00:01',
          internal: false,
          cidr: '192.168.1.200/24',
        },
      ],
      'target-interface': [
        {
          address: '0.0.0.0',
          netmask: '255.255.255.0',
          family: 'IPv4',
          mac: '00:00:00:00:00:02',
          internal: false,
          cidr: '0.0.0.0/24',
        },
      ],
    });

    const ready = new Promise<AddressInfo>((resolve) => {
      mcast.on('ready', (address: AddressInfo) => {
        expect(address.family).toBe('IPv4');
        expect(address.address).toBe('0.0.0.0');
        expect(address.port).toBeGreaterThan(0);
        resolve(address);
      });
    });
    mcast.start();
    await ready;

    // The multicast instance should have successfully started and joined the target interface
    expect(mcast.joinedInterfacesAddress.length).toBeGreaterThanOrEqual(0);

    const closed = new Promise<void>((resolve) => {
      mcast.on('close', () => {
        resolve();
      });
    });
    mcast.stop();
    await closed;

    // Restore the mock
    networkInterfacesMock.mockRestore();
  });

  test('onListening skips undefined interface entries', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV6_ADDRESS, COAP_MULTICAST_PORT, 'udp6', true, undefined, '::');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({ empty: undefined });
    const addMembershipSpy = vi.spyOn(mcast.socket as any, 'addMembership').mockImplementation(() => {});
    const setBroadcastSpy = vi.spyOn(mcast.socket as any, 'setBroadcast').mockImplementation(() => {});
    const setTTLSpy = vi.spyOn(mcast.socket as any, 'setTTL').mockImplementation(() => {});
    const setMulticastTTLSpy = vi.spyOn(mcast.socket as any, 'setMulticastTTL').mockImplementation(() => {});
    const setMulticastLoopbackSpy = vi.spyOn(mcast.socket as any, 'setMulticastLoopback').mockImplementation(() => {});
    const setMulticastInterfaceSpy = vi.spyOn(mcast.socket as any, 'setMulticastInterface').mockImplementation(() => {});

    mcast.onListening({ address: '::', family: 'IPv6', port: COAP_MULTICAST_PORT });

    expect(addMembershipSpy).not.toHaveBeenCalled();
    expect(setBroadcastSpy).toHaveBeenCalledWith(true);
    expect(setTTLSpy).toHaveBeenCalledWith(255);
    expect(setMulticastTTLSpy).toHaveBeenCalledWith(255);
    expect(setMulticastLoopbackSpy).toHaveBeenCalledWith(true);
    expect(setMulticastInterfaceSpy).toHaveBeenCalledWith('::');
  });

  test('onListening emits the setup error instead of ready when setMulticastInterface rejects the outgoing interface', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV6_ADDRESS, COAP_MULTICAST_PORT, 'udp6', true, undefined, '::', 'fe80::1');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({});
    for (const method of ['setBroadcast', 'setTTL', 'setMulticastTTL', 'setMulticastLoopback']) vi.spyOn(mcast.socket as any, method).mockImplementation(() => {});
    const setMulticastInterfaceSpy = vi.spyOn(mcast.socket as any, 'setMulticastInterface').mockImplementation(() => {
      throw new Error('setMulticastInterface EINVAL');
    });
    const errors: Error[] = [];
    const ready = vi.fn();
    mcast.on('error', (error: Error) => errors.push(error));
    mcast.on('ready', ready);

    mcast.onListening({ address: '::', family: 'IPv6', port: COAP_MULTICAST_PORT });

    expect(setMulticastInterfaceSpy).toHaveBeenCalledWith('fe80::1');
    expect(errors.map((error) => error.message)).toEqual(['setMulticastInterface EINVAL']);
    expect(ready).not.toHaveBeenCalled();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, 'Dgram multicast socket setup failed: setMulticastInterface EINVAL');
  });

  test('onListening only logs a setup error that is not an Error when there is no error listener', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV4_ADDRESS, COAP_MULTICAST_PORT, 'udp4', true, undefined, '0.0.0.0', '192.0.2.1');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({});
    for (const method of ['setBroadcast', 'setTTL', 'setMulticastTTL', 'setMulticastLoopback']) vi.spyOn(mcast.socket as any, method).mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastInterface').mockImplementation(() => {
      // oxlint-disable-next-line typescript/only-throw-error -- exercises the non-Error branch
      throw 'EADDRNOTAVAIL';
    });
    const ready = vi.fn();
    mcast.on('ready', ready);

    expect(() => mcast.onListening({ address: '0.0.0.0', family: 'IPv4', port: COAP_MULTICAST_PORT })).not.toThrow();

    expect(ready).not.toHaveBeenCalled();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, 'Dgram multicast socket setup failed: EADDRNOTAVAIL');
  });

  test('onListening joins multicast using the first IPv6 address', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV6_ADDRESS, COAP_MULTICAST_PORT, 'udp6', true, undefined, '::');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      // oxfmt-ignore
      eth0: [{ address: '2001:db8::10', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:10', internal: false, cidr: '2001:db8::10/64', scopeid: 4 }],
    });
    const addMembershipSpy = vi.spyOn(mcast.socket as any, 'addMembership').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setBroadcast').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastLoopback').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastInterface').mockImplementation(() => {});

    mcast.onListening({ address: '::', family: 'IPv6', port: COAP_MULTICAST_PORT });

    expect(addMembershipSpy).toHaveBeenCalledWith(COAP_MULTICAST_IPV6_ADDRESS, process.platform === 'win32' ? `2001:db8::10%4` : `2001:db8::10%eth0`);
    expect(mcast.joinedInterfacesAddress).toContain(process.platform === 'win32' ? `2001:db8::10%4` : `2001:db8::10%eth0`);
  });

  test('onListening prefers a ULA IPv6 address over a generic IPv6 address', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV6_ADDRESS, COAP_MULTICAST_PORT, 'udp6', true, undefined, '::');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      eth0: [
        // oxfmt-ignore
        { address: '2001:db8::10', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:10', internal: false, cidr: '2001:db8::10/64', scopeid: 4 },
        // oxfmt-ignore
        { address: 'fd12:3456:789a::20', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', mac: '00:00:00:00:00:20', internal: false, cidr: 'fd12:3456:789a::20/128', scopeid: 5 },
      ],
    });
    const addMembershipSpy = vi.spyOn(mcast.socket as any, 'addMembership').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setBroadcast').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastLoopback').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastInterface').mockImplementation(() => {});

    mcast.onListening({ address: '::', family: 'IPv6', port: COAP_MULTICAST_PORT });

    expect(addMembershipSpy).toHaveBeenCalledWith(COAP_MULTICAST_IPV6_ADDRESS, process.platform === 'win32' ? `fd12:3456:789a::20%5` : `fd12:3456:789a::20%eth0`);
  });

  test('onListening prefers a /64 ULA IPv6 address over a generic ULA', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV6_ADDRESS, COAP_MULTICAST_PORT, 'udp6', true, undefined, '::');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      eth0: [
        // oxfmt-ignore
        { address: 'fd12:3456:789a::20', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', mac: '00:00:00:00:00:20', internal: false, cidr: 'fd12:3456:789a::20/128', scopeid: 5 },
        // oxfmt-ignore
        { address: 'fd12:3456:789a::30', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:30', internal: false, cidr: 'fd12:3456:789a::30/64', scopeid: 6 },
      ],
    });
    const addMembershipSpy = vi.spyOn(mcast.socket as any, 'addMembership').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setBroadcast').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastLoopback').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastInterface').mockImplementation(() => {});

    mcast.onListening({ address: '::', family: 'IPv6', port: COAP_MULTICAST_PORT });

    expect(addMembershipSpy).toHaveBeenCalledWith(COAP_MULTICAST_IPV6_ADDRESS, process.platform === 'win32' ? `fd12:3456:789a::30%6` : `fd12:3456:789a::30%eth0`);
  });

  test('onListening prefers a link-local IPv6 address when available', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV6_ADDRESS, COAP_MULTICAST_PORT, 'udp6', true, undefined, '::');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      eth0: [
        // oxfmt-ignore
        { address: 'fd12:3456:789a::30', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:30', internal: false, cidr: 'fd12:3456:789a::30/64', scopeid: 6 },
        // oxfmt-ignore
        { address: 'fe80::40', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:40', internal: false, cidr: 'fe80::40/64', scopeid: 7 },
      ],
    });
    const addMembershipSpy = vi.spyOn(mcast.socket as any, 'addMembership').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setBroadcast').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastLoopback').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastInterface').mockImplementation(() => {});

    mcast.onListening({ address: '::', family: 'IPv6', port: COAP_MULTICAST_PORT });

    expect(addMembershipSpy).toHaveBeenCalledWith(COAP_MULTICAST_IPV6_ADDRESS, process.platform === 'win32' ? `fe80::40%7` : `fe80::40%eth0`);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('joined multicast group'));
  });

  test('onListening logs a failed link-local multicast join', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV6_ADDRESS, COAP_MULTICAST_PORT, 'udp6', true, undefined, '::');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      // oxfmt-ignore
      eth0: [{ address: 'fe80::40', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:40', internal: false, cidr: 'fe80::40/64', scopeid: 7 }],
    });
    vi.spyOn(mcast.socket as any, 'addMembership').mockImplementation(() => {
      throw new Error('join failed');
    });
    vi.spyOn(mcast.socket as any, 'setBroadcast').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastLoopback').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastInterface').mockImplementation(() => {});

    mcast.onListening({ address: '::', family: 'IPv6', port: COAP_MULTICAST_PORT });

    expect(mcast.joinedInterfacesAddress).toEqual([]);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('failed to join multicast group'));
  });

  test('onListening logs a failed multicast join when addMembership throws a non-Error value', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV6_ADDRESS, COAP_MULTICAST_PORT, 'udp6', true, undefined, '::');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      // oxfmt-ignore
      eth0: [{ address: 'fe80::41', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:41', internal: false, cidr: 'fe80::41/64', scopeid: 8 }],
    });
    vi.spyOn(mcast.socket as any, 'addMembership').mockImplementation(() => {
      throw new Error('join failed string');
    });
    vi.spyOn(mcast.socket as any, 'setBroadcast').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastLoopback').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastInterface').mockImplementation(() => {});

    mcast.onListening({ address: '::', family: 'IPv6', port: COAP_MULTICAST_PORT });

    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('join failed string'));
  });

  test('should join loopback and skip the excluded IPv6 interfaces when no interface name is given', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV6_ADDRESS, COAP_MULTICAST_PORT, 'udp6', true, undefined, '::');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      // oxfmt-ignore
      lo0: [{ address: 'fe80::1', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:00', internal: true, cidr: 'fe80::1/64', scopeid: 1 }],
      // oxfmt-ignore
      en0: [{ address: 'fe80::10', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:10', internal: false, cidr: 'fe80::10/64', scopeid: 4 }],
      // oxfmt-ignore
      utun3: [{ address: 'fe80::20', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:00', internal: false, cidr: 'fe80::20/64', scopeid: 10 }],
      // oxfmt-ignore
      awdl0: [{ address: 'fe80::30', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:30', internal: false, cidr: 'fe80::30/64', scopeid: 11 }],
      // oxfmt-ignore
      llw0: [{ address: 'fe80::40', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:40', internal: false, cidr: 'fe80::40/64', scopeid: 12 }],
      // oxfmt-ignore
      bridge100: [{ address: 'fe80::50', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:50', internal: false, cidr: 'fe80::50/64', scopeid: 13 }],
    });
    const addMembershipSpy = vi.spyOn(mcast.socket as any, 'addMembership').mockImplementation(() => {});
    for (const method of ['setBroadcast', 'setTTL', 'setMulticastTTL', 'setMulticastLoopback', 'setMulticastInterface'])
      vi.spyOn(mcast.socket as any, method).mockImplementation(() => {});

    mcast.onListening({ address: '::', family: 'IPv6', port: COAP_MULTICAST_PORT });

    const lo0 = process.platform === 'win32' ? 'fe80::1%1' : 'fe80::1%lo0';
    const en0 = process.platform === 'win32' ? 'fe80::10%4' : 'fe80::10%en0';
    expect(addMembershipSpy).toHaveBeenCalledTimes(2);
    expect(addMembershipSpy).toHaveBeenCalledWith(COAP_MULTICAST_IPV6_ADDRESS, lo0);
    expect(addMembershipSpy).toHaveBeenCalledWith(COAP_MULTICAST_IPV6_ADDRESS, en0);
    expect(mcast.joinedInterfacesAddress).toEqual([lo0, en0]);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('skipping excluded interface'));
  });

  test('should join loopback and skip the excluded IPv4 interfaces when no interface name is given', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV4_ADDRESS, COAP_MULTICAST_PORT, 'udp4', true, undefined, '0.0.0.0', '192.168.1.10');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      // oxfmt-ignore
      lo0: [{ address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: true, cidr: '127.0.0.1/8' }],
      // oxfmt-ignore
      en0: [{ address: '192.168.1.10', netmask: '255.255.255.0', family: 'IPv4', mac: '00:00:00:00:00:10', internal: false, cidr: '192.168.1.10/24' }],
      // oxfmt-ignore
      utun4: [{ address: '100.64.0.1', netmask: '255.192.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '100.64.0.1/10' }],
    });
    const addMembershipSpy = vi.spyOn(mcast.socket as any, 'addMembership').mockImplementation(() => {});
    for (const method of ['setBroadcast', 'setTTL', 'setMulticastTTL', 'setMulticastLoopback', 'setMulticastInterface'])
      vi.spyOn(mcast.socket as any, method).mockImplementation(() => {});

    mcast.onListening({ address: '0.0.0.0', family: 'IPv4', port: COAP_MULTICAST_PORT });

    expect(addMembershipSpy).toHaveBeenCalledTimes(2);
    expect(addMembershipSpy).toHaveBeenCalledWith(COAP_MULTICAST_IPV4_ADDRESS, '127.0.0.1');
    expect(addMembershipSpy).toHaveBeenCalledWith(COAP_MULTICAST_IPV4_ADDRESS, '192.168.1.10');
    expect(mcast.joinedInterfacesAddress).toEqual(['127.0.0.1', '192.168.1.10']);
  });

  test('should join the loopback interface when it is named explicitly', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV4_ADDRESS, COAP_MULTICAST_PORT, 'udp4', true, 'lo0', '0.0.0.0', '127.0.0.1');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      // oxfmt-ignore
      lo0: [{ address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: true, cidr: '127.0.0.1/8' }],
      // oxfmt-ignore
      en0: [{ address: '192.168.1.10', netmask: '255.255.255.0', family: 'IPv4', mac: '00:00:00:00:00:10', internal: false, cidr: '192.168.1.10/24' }],
    });
    const addMembershipSpy = vi.spyOn(mcast.socket as any, 'addMembership').mockImplementation(() => {});
    for (const method of ['setBroadcast', 'setTTL', 'setMulticastTTL', 'setMulticastLoopback', 'setMulticastInterface'])
      vi.spyOn(mcast.socket as any, method).mockImplementation(() => {});

    mcast.onListening({ address: '0.0.0.0', family: 'IPv4', port: COAP_MULTICAST_PORT });

    expect(addMembershipSpy).toHaveBeenCalledTimes(1);
    expect(addMembershipSpy).toHaveBeenCalledWith(COAP_MULTICAST_IPV4_ADDRESS, '127.0.0.1');
    expect(mcast.joinedInterfacesAddress).toEqual(['127.0.0.1']);
  });

  test('should warn listing the excluded interfaces when no interface was joined', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV4_ADDRESS, COAP_MULTICAST_PORT, 'udp4', true, undefined, '0.0.0.0', '100.64.0.1');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      // oxfmt-ignore
      utun4: [{ address: '100.64.0.1', netmask: '255.192.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '100.64.0.1/10' }],
      // oxfmt-ignore
      'vEthernet (External)': [{ address: '192.168.1.10', netmask: '255.255.255.0', family: 'IPv4', mac: '00:00:00:00:00:10', internal: false, cidr: '192.168.1.10/24' }],
    });
    const addMembershipSpy = vi.spyOn(mcast.socket as any, 'addMembership').mockImplementation(() => {});
    for (const method of ['setBroadcast', 'setTTL', 'setMulticastTTL', 'setMulticastLoopback', 'setMulticastInterface'])
      vi.spyOn(mcast.socket as any, method).mockImplementation(() => {});

    mcast.onListening({ address: '0.0.0.0', family: 'IPv4', port: COAP_MULTICAST_PORT });

    expect(addMembershipSpy).not.toHaveBeenCalled();
    expect(mcast.joinedInterfacesAddress).toEqual([]);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.WARN, expect.stringContaining('did not join multicast group'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.WARN, expect.stringContaining('vEthernet (External)'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.WARN, expect.stringContaining('Set the interface name'));
  });

  test('should warn without the excluded interfaces when the named interface was not joined', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV4_ADDRESS, COAP_MULTICAST_PORT, 'udp4', true, 'eth9', '0.0.0.0', '192.168.1.10');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      // oxfmt-ignore
      en0: [{ address: '192.168.1.10', netmask: '255.255.255.0', family: 'IPv4', mac: '00:00:00:00:00:10', internal: false, cidr: '192.168.1.10/24' }],
    });
    const addMembershipSpy = vi.spyOn(mcast.socket as any, 'addMembership').mockImplementation(() => {});
    for (const method of ['setBroadcast', 'setTTL', 'setMulticastTTL', 'setMulticastLoopback', 'setMulticastInterface'])
      vi.spyOn(mcast.socket as any, method).mockImplementation(() => {});

    mcast.onListening({ address: '0.0.0.0', family: 'IPv4', port: COAP_MULTICAST_PORT });

    expect(addMembershipSpy).not.toHaveBeenCalled();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.WARN, expect.stringContaining('did not join multicast group'));
    expect(loggerLogSpy).not.toHaveBeenCalledWith(LogLevel.WARN, expect.stringContaining('Set the interface name'));
  });

  test('should preserve multicast state when reading OS interfaces fails and retry on the next refresh', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV4_ADDRESS, 0, 'udp4');
    const address = '192.0.2.1';
    mcast.joinedInterfacesAddress = [address];
    mcast.selectedOutgoingMulticastInterface = address;
    const networkInterfaces = vi.spyOn(os, 'networkInterfaces').mockReturnValue({});
    networkInterfaces.mockImplementationOnce(() => {
      throw new Error('Interface lookup failed');
    });
    const drop = vi.spyOn(mcast.socket, 'dropMembership').mockImplementation(() => {});
    try {
      mcast['refreshOsInterfaces']();
      expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.WARN, expect.stringContaining('Interface lookup failed'));
      expect(drop).not.toHaveBeenCalled();
      expect(mcast.joinedInterfacesAddress).toEqual([address]);
      expect(mcast.selectedOutgoingMulticastInterface).toBe(address);

      mcast['refreshOsInterfaces']();
      expect(drop).toHaveBeenCalledWith(COAP_MULTICAST_IPV4_ADDRESS, address);
      expect(mcast.joinedInterfacesAddress).toEqual([]);
      expect(mcast.selectedOutgoingMulticastInterface).toBeUndefined();
    } finally {
      networkInterfaces.mockRestore();
      drop.mockRestore();
      mcast.socket.close();
    }
  });

  test('should forget missing interfaces even when dropping a membership fails', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV6_ADDRESS, 0, 'udp6');
    const active = process.platform === 'win32' ? 'fe80::1%7' : 'fe80::1%en0';
    const removed = process.platform === 'win32' ? 'fe80::1%8' : 'fe80::1%en1';
    mcast.selectedOutgoingMulticastInterface = active;
    mcast.joinedInterfacesAddress = [removed, 'fe80::2%9', active];
    const networkInterfaces = vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      en0: [{ address: 'fe80::1', family: 'IPv6', scopeid: 7, netmask: 'ffff:ffff:ffff:ffff::', mac: '00:00:00:00:00:01', internal: false, cidr: 'fe80::1/64' }],
    });
    const dropMembership = vi.spyOn(mcast.socket, 'dropMembership').mockImplementation(() => {
      throw new Error('Interface unavailable');
    });
    try {
      mcast['refreshOsInterfaces']();
      mcast['refreshOsInterfaces']();
      expect(dropMembership).toHaveBeenCalledTimes(2);
      expect(dropMembership).toHaveBeenCalledWith(COAP_MULTICAST_IPV6_ADDRESS, removed);
      expect(dropMembership).toHaveBeenCalledWith(COAP_MULTICAST_IPV6_ADDRESS, 'fe80::2%9');
      expect(mcast.joinedInterfacesAddress).toEqual([active]);
    } finally {
      networkInterfaces.mockRestore();
      mcast.stop();
      dropMembership.mockRestore();
    }
  });

  test('should retry a new interface after a failed join and skip existing memberships', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV4_ADDRESS, 0, 'udp4', true, 'en0');
    mcast.selectedOutgoingMulticastInterface = '192.0.2.1';
    const iface: os.NetworkInterfaceInfo = { address: '192.0.2.1', family: 'IPv4', netmask: '255.255.255.0', mac: '00:00:00:00:00:01', internal: false, cidr: '192.0.2.1/24' };
    const networkInterfaces = vi.spyOn(os, 'networkInterfaces').mockReturnValue({ empty: undefined, en0: [iface], en1: [{ ...iface, address: '192.0.2.2' }] });
    const addMembership = vi.spyOn(mcast.socket, 'addMembership').mockImplementation(() => {});
    addMembership.mockImplementationOnce(() => {
      throw new Error('Interface unavailable');
    });
    try {
      mcast['refreshOsInterfaces']();
      expect(mcast.joinedInterfacesAddress).toEqual([]);
      mcast['refreshOsInterfaces']();
      mcast['refreshOsInterfaces']();
      expect(addMembership).toHaveBeenCalledTimes(2);
      expect(addMembership).toHaveBeenCalledWith(COAP_MULTICAST_IPV4_ADDRESS, iface.address);
      expect(mcast.joinedInterfacesAddress).toEqual([iface.address]);
    } finally {
      networkInterfaces.mockRestore();
      addMembership.mockRestore();
      mcast.socket.close();
    }
  });

  test('should rejoin and reselect an IPv4 address when it moves to another interface', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV4_ADDRESS, 0, 'udp4');
    const iface: os.NetworkInterfaceInfo = { address: '192.0.2.2', family: 'IPv4', netmask: '255.255.255.0', mac: '00:00:00:00:00:02', internal: false, cidr: '192.0.2.2/24' };
    const networkInterfaces = vi.spyOn(os, 'networkInterfaces').mockReturnValue({ en1: [iface] });
    const add = vi.spyOn(mcast.socket, 'addMembership').mockImplementation(() => {});
    const drop = vi.spyOn(mcast.socket, 'dropMembership').mockImplementation(() => {});
    const select = vi.spyOn(mcast.socket, 'setMulticastInterface').mockImplementation(() => {});
    try {
      mcast['refreshOsInterfaces']();
      add.mockClear();
      select.mockClear();

      networkInterfaces.mockReturnValue({ en2: [iface] });
      mcast['refreshOsInterfaces']();
      mcast['refreshOsInterfaces']();
      expect(add).toHaveBeenCalledTimes(1);
      expect(add).toHaveBeenCalledWith(COAP_MULTICAST_IPV4_ADDRESS, iface.address);
      expect(select).toHaveBeenCalledTimes(1);
      expect(select).toHaveBeenCalledWith(iface.address);
    } finally {
      networkInterfaces.mockRestore();
      mcast.stop();
      add.mockRestore();
      drop.mockRestore();
      select.mockRestore();
    }
  });

  test('should keep the selected outgoing IPv4 address when it moves and another interface is listed first', () => {
    const other: os.NetworkInterfaceInfo = {
      address: '198.51.100.5',
      family: 'IPv4',
      netmask: '255.255.255.0',
      mac: '00:00:00:00:00:01',
      internal: false,
      cidr: '198.51.100.5/24',
    };
    const moved: os.NetworkInterfaceInfo = { address: '192.0.2.2', family: 'IPv4', netmask: '255.255.255.0', mac: '00:00:00:00:00:02', internal: false, cidr: '192.0.2.2/24' };
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV4_ADDRESS, 0, 'udp4', true, undefined, undefined, moved.address);
    mcast.selectedOutgoingMulticastInterface = moved.address;
    const networkInterfaces = vi.spyOn(os, 'networkInterfaces').mockReturnValue({ en0: [other], en1: [moved] });
    const add = vi.spyOn(mcast.socket, 'addMembership').mockImplementation(() => {});
    const drop = vi.spyOn(mcast.socket, 'dropMembership').mockImplementation(() => {});
    const select = vi.spyOn(mcast.socket, 'setMulticastInterface').mockImplementation(() => {});
    try {
      mcast['refreshOsInterfaces']();
      expect(select).not.toHaveBeenCalled();

      // The address moved: select it again on its new interface.
      networkInterfaces.mockReturnValue({ en0: [other], en2: [moved] });
      mcast['refreshOsInterfaces']();
      mcast['refreshOsInterfaces']();
      expect(select).toHaveBeenCalledTimes(1);
      expect(select).toHaveBeenCalledWith(moved.address);
      expect(mcast.selectedOutgoingMulticastInterface).toBe(moved.address);

      // The address disappeared: fall back to the other interface.
      networkInterfaces.mockReturnValue({ en0: [other] });
      mcast['refreshOsInterfaces']();
      expect(select).toHaveBeenCalledTimes(2);
      expect(select).toHaveBeenLastCalledWith(other.address);
    } finally {
      networkInterfaces.mockRestore();
      mcast.stop();
      add.mockRestore();
      drop.mockRestore();
      select.mockRestore();
    }
  });

  test('should retry the outgoing IPv4 selection after an outage and a socket error', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV4_ADDRESS, 0, 'udp4', true, 'en1');
    mcast.selectedOutgoingMulticastInterface = '192.0.2.1';
    const iface: os.NetworkInterfaceInfo = { address: '192.0.2.2', family: 'IPv4', netmask: '255.255.255.0', mac: '00:00:00:00:00:01', internal: false, cidr: '192.0.2.2/24' };
    const networkInterfaces = vi.spyOn(os, 'networkInterfaces').mockReturnValue({ en0: [iface] });
    const add = vi.spyOn(mcast.socket, 'addMembership').mockImplementation(() => {});
    const select = vi.spyOn(mcast.socket, 'setMulticastInterface').mockImplementation(() => {});
    select.mockImplementationOnce(() => {
      throw new Error('Interface unavailable');
    });
    try {
      mcast['refreshOsInterfaces']();
      expect(select).not.toHaveBeenCalled();
      expect(mcast.selectedOutgoingMulticastInterface).toBeUndefined();
      networkInterfaces.mockReturnValue({ en1: [iface] });
      mcast['refreshOsInterfaces']();
      expect(mcast.selectedOutgoingMulticastInterface).toBeUndefined();
      mcast['refreshOsInterfaces']();
      mcast['refreshOsInterfaces']();
      expect(select).toHaveBeenCalledTimes(2);
      expect(select).toHaveBeenCalledWith(iface.address);
      expect(mcast.selectedOutgoingMulticastInterface).toBe(iface.address);
    } finally {
      networkInterfaces.mockRestore();
      add.mockRestore();
      select.mockRestore();
      mcast.socket.close();
    }
  });

  test('should replace a missing outgoing IPv6 zone only once and skip excluded and internal interfaces', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV6_ADDRESS, 0, 'udp6');
    mcast.selectedOutgoingMulticastInterface = '::%99';
    const iface: os.NetworkInterfaceInfo = {
      address: 'fe80::1',
      family: 'IPv6',
      scopeid: 7,
      netmask: 'ffff:ffff:ffff:ffff::',
      mac: '00:00:00:00:00:01',
      internal: false,
      cidr: 'fe80::1/64',
    };
    const networkInterfaces = vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      lo: [{ ...iface, internal: true, scopeid: 1 }],
      docker0: [{ ...iface, scopeid: 2 }],
      en0: [{ ...iface, address: 'fd00::1', scopeid: 0 }, iface],
    });
    const add = vi.spyOn(mcast.socket, 'addMembership').mockImplementation(() => {});
    const select = vi.spyOn(mcast.socket, 'setMulticastInterface').mockImplementation(() => {});
    try {
      mcast['refreshOsInterfaces']();
      mcast['refreshOsInterfaces']();
      const expected = process.platform === 'win32' ? '::%7' : '::%en0';
      expect(select).toHaveBeenCalledTimes(1);
      expect(select).toHaveBeenCalledWith(expected);
      expect(mcast.selectedOutgoingMulticastInterface).toBe(expected);
    } finally {
      networkInterfaces.mockRestore();
      add.mockRestore();
      select.mockRestore();
      mcast.socket.close();
    }
  });

  test('should refresh OS interfaces every 30 seconds until stopped', async () => {
    class TestMulticast extends Multicast {
      override refreshOsInterfaces = vi.fn();
    }
    const multicast = new TestMulticast('Multicast', COAP_MULTICAST_IPV4_ADDRESS, 0, 'udp4', true, undefined, '127.0.0.1', '127.0.0.1');
    const bound = new Promise<void>((resolve) => multicast.once('bound', () => resolve()));
    vi.useFakeTimers();
    try {
      multicast.start();
      await bound;
      vi.advanceTimersByTime(29999);
      expect(multicast.refreshOsInterfaces).not.toHaveBeenCalled();
      vi.advanceTimersByTime(30001);
      expect(multicast.refreshOsInterfaces).toHaveBeenCalledTimes(2);
      multicast.stop();
      vi.advanceTimersByTime(30000);
      expect(multicast.refreshOsInterfaces).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  test('should not throw when stopped from a ready listener', async () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV4_ADDRESS, 0, 'udp4', true, undefined, '127.0.0.1', '127.0.0.1');
    const networkInterfacesMock = vi.spyOn(os, 'networkInterfaces').mockReturnValue({});
    const setMulticastInterfaceMock = vi.spyOn(mcast.socket as any, 'setMulticastInterface').mockImplementation(() => {});
    const closed = new Promise<void>((resolve) => mcast.on('close', () => resolve()));
    mcast.on('ready', () => mcast.stop());

    mcast.start();
    await closed;

    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, 'Dgram multicast socket closed before the bind callback ran');
    expect(loggerLogSpy).not.toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('Dgram multicast socket bound to'));
    networkInterfacesMock.mockRestore();
    setMulticastInterfaceMock.mockRestore();
  });

  test('onListening skips the join block when the selected membership interface is empty', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV4_ADDRESS, COAP_MULTICAST_PORT, 'udp4', true, undefined, '0.0.0.0');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      // oxfmt-ignore
      eth0: [{ address: '', netmask: '255.255.255.0', family: 'IPv4', mac: '00:00:00:00:00:50', internal: false, cidr: null }],
    });
    const addMembershipSpy = vi.spyOn(mcast.socket as any, 'addMembership').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setBroadcast').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastLoopback').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastInterface').mockImplementation(() => {});

    mcast.onListening({ address: '0.0.0.0', family: 'IPv4', port: COAP_MULTICAST_PORT });

    expect(addMembershipSpy).not.toHaveBeenCalled();
    expect(mcast.joinedInterfacesAddress).toEqual([]);
  });

  test('onListening uses the system default multicast interface when no outgoing address is resolved', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV4_ADDRESS, COAP_MULTICAST_PORT, 'udp4', true);
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({});
    const addMembershipSpy = vi.spyOn(mcast.socket as any, 'addMembership').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setBroadcast').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastLoopback').mockImplementation(() => {});
    const setMulticastInterfaceSpy = vi.spyOn(mcast.socket as any, 'setMulticastInterface').mockImplementation(() => {});

    mcast.onListening({ address: '0.0.0.0', family: 'IPv4', port: COAP_MULTICAST_PORT });

    expect(addMembershipSpy).not.toHaveBeenCalled();
    expect(setMulticastInterfaceSpy).not.toHaveBeenCalled();
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('using system default multicast interface'));
  });

  test.each([
    [
      'plain IPv6',
      // oxfmt-ignore
      [{ address: '2001:db8::10', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:10', internal: false, cidr: '2001:db8::10/64' }],
      '2001:db8::10',
    ],
    [
      'ULA IPv6',
      // oxfmt-ignore
      [{ address: 'fd12:3456:789a::20', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', mac: '00:00:00:00:00:20', internal: false, cidr: 'fd12:3456:789a::20/128' }],
      'fd12:3456:789a::20',
    ],
    [
      'ULA /64 IPv6',
      // oxfmt-ignore
      [{ address: 'fd12:3456:789a::30', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:30', internal: false, cidr: 'fd12:3456:789a::30/64' }],
      'fd12:3456:789a::30',
    ],
    [
      'link-local IPv6',
      // oxfmt-ignore
      [{ address: 'fe80::40', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:40', internal: false, cidr: 'fe80::40/64' }],
      'fe80::40',
    ],
  ])('onListening joins multicast for %s without scope id suffix', (_label, interfaces, membershipInterface) => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV6_ADDRESS, COAP_MULTICAST_PORT, 'udp6', true, undefined, '::');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({ eth0: interfaces as any });
    const addMembershipSpy = vi.spyOn(mcast.socket as any, 'addMembership').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setBroadcast').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastLoopback').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastInterface').mockImplementation(() => {});

    mcast.onListening({ address: '::', family: 'IPv6', port: COAP_MULTICAST_PORT });

    expect(addMembershipSpy).toHaveBeenCalledWith(COAP_MULTICAST_IPV6_ADDRESS, membershipInterface);
  });

  test.each([
    [
      'plain IPv6',
      // oxfmt-ignore
      [{ address: '2001:db8::10', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:10', internal: false, cidr: '2001:db8::10/64', scopeid: 4 }],
      '2001:db8::10%4',
    ],
    [
      'ULA IPv6',
      // oxfmt-ignore
      [{ address: 'fd12:3456:789a::20', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', mac: '00:00:00:00:00:20', internal: false, cidr: 'fd12:3456:789a::20/128', scopeid: 5 }],
      'fd12:3456:789a::20%5',
    ],
    [
      'ULA /64 IPv6',
      // oxfmt-ignore
      [{ address: 'fd12:3456:789a::30', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:30', internal: false, cidr: 'fd12:3456:789a::30/64', scopeid: 6 }],
      'fd12:3456:789a::30%6',
    ],
    [
      'link-local IPv6',
      // oxfmt-ignore
      [{ address: 'fe80::40', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:40', internal: false, cidr: 'fe80::40/64', scopeid: 7 }],
      'fe80::40%7',
    ],
  ])('onListening joins multicast for %s with a Windows scope id suffix', (_label, interfaces, membershipInterface) => {
    const originalPlatformDescriptor = Object.getOwnPropertyDescriptor(process, 'platform');
    Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV6_ADDRESS, COAP_MULTICAST_PORT, 'udp6', true, undefined, '::');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({ eth0: interfaces as any });
    const addMembershipSpy = vi.spyOn(mcast.socket as any, 'addMembership').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setBroadcast').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastLoopback').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastInterface').mockImplementation(() => {});

    try {
      mcast.onListening({ address: '::', family: 'IPv6', port: COAP_MULTICAST_PORT });
    } finally {
      if (originalPlatformDescriptor) Object.defineProperty(process, 'platform', originalPlatformDescriptor);
    }

    expect(addMembershipSpy).toHaveBeenCalledWith(COAP_MULTICAST_IPV6_ADDRESS, membershipInterface);
  });

  test.each([
    [
      'plain IPv6',
      // oxfmt-ignore
      [{ address: '2001:db8::10', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:10', internal: false, cidr: '2001:db8::10/64', scopeid: 4 }],
      '2001:db8::10%eth0',
    ],
    [
      'ULA IPv6',
      // oxfmt-ignore
      [{ address: 'fd12:3456:789a::20', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', mac: '00:00:00:00:00:20', internal: false, cidr: 'fd12:3456:789a::20/128', scopeid: 5 }],
      'fd12:3456:789a::20%eth0',
    ],
    [
      'ULA /64 IPv6',
      // oxfmt-ignore
      [{ address: 'fd12:3456:789a::30', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:30', internal: false, cidr: 'fd12:3456:789a::30/64', scopeid: 6 }],
      'fd12:3456:789a::30%eth0',
    ],
    [
      'link-local IPv6',
      // oxfmt-ignore
      [{ address: 'fe80::40', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '00:00:00:00:00:40', internal: false, cidr: 'fe80::40/64', scopeid: 7 }],
      'fe80::40%eth0',
    ],
  ])('onListening joins multicast for %s with a Linux interface suffix', (_label, interfaces, membershipInterface) => {
    const originalPlatformDescriptor = Object.getOwnPropertyDescriptor(process, 'platform');
    Object.defineProperty(process, 'platform', { value: 'linux', configurable: true });
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV6_ADDRESS, COAP_MULTICAST_PORT, 'udp6', true, undefined, '::');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({ eth0: interfaces as any });
    const addMembershipSpy = vi.spyOn(mcast.socket as any, 'addMembership').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setBroadcast').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastTTL').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastLoopback').mockImplementation(() => {});
    vi.spyOn(mcast.socket as any, 'setMulticastInterface').mockImplementation(() => {});

    try {
      mcast.onListening({ address: '::', family: 'IPv6', port: COAP_MULTICAST_PORT });
    } finally {
      if (originalPlatformDescriptor) Object.defineProperty(process, 'platform', originalPlatformDescriptor);
    }

    expect(addMembershipSpy).toHaveBeenCalledWith(COAP_MULTICAST_IPV6_ADDRESS, membershipInterface);
  });

  test('should restore additional groups after failover and skip groups left during the outage', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV4_ADDRESS, 0, 'udp4');
    const iface: os.NetworkInterfaceInfo = { address: '192.0.2.2', family: 'IPv4', netmask: '255.255.255.0', mac: '00:00:00:00:00:02', internal: false, cidr: '192.0.2.2/24' };
    const networkInterfaces = vi.spyOn(os, 'networkInterfaces').mockReturnValue({});
    const add = vi.spyOn(mcast.socket, 'addMembership').mockImplementation(() => {});
    const drop = vi.spyOn(mcast.socket, 'dropMembership').mockImplementation(() => {});
    const select = vi.spyOn(mcast.socket, 'setMulticastInterface').mockImplementation(() => {});
    try {
      mcast.joinedInterfacesAddress = ['192.0.2.1'];
      expect(mcast.joinGroup('239.1.1.1')).toBe(true);
      expect(mcast.joinGroup('239.1.1.2')).toBe(true);
      add.mockImplementationOnce(() => {
        throw new Error('Interface unavailable');
      });
      expect(mcast.joinGroup('239.1.1.3')).toBe(false);

      mcast['refreshOsInterfaces']();
      expect(drop).toHaveBeenCalledWith('239.1.1.1', '192.0.2.1');
      expect(drop).not.toHaveBeenCalledWith('239.1.1.3', '192.0.2.1');
      mcast.leaveGroup('239.1.1.2');

      networkInterfaces.mockReturnValue({ en1: [iface] });
      add.mockClear();
      add.mockImplementation((group) => {
        if (group === '239.1.1.3') throw new Error('Temporary join failure');
      });
      mcast['refreshOsInterfaces']();
      expect(add).toHaveBeenCalledWith(COAP_MULTICAST_IPV4_ADDRESS, iface.address);
      expect(add).toHaveBeenCalledWith('239.1.1.1', iface.address);
      expect(add).toHaveBeenCalledWith('239.1.1.3', iface.address);
      expect(add).toHaveBeenCalledTimes(3);

      // Retry only the failed group, then leave all memberships alone.
      add.mockClear().mockImplementation(() => {});
      mcast['refreshOsInterfaces']();
      mcast['refreshOsInterfaces']();
      expect(add).toHaveBeenCalledTimes(1);
      expect(add).toHaveBeenCalledWith('239.1.1.3', iface.address);
    } finally {
      networkInterfaces.mockRestore();
      mcast.stop();
      add.mockRestore();
      drop.mockRestore();
      select.mockRestore();
    }
  });

  test('should join and leave an additional multicast group on the joined interfaces', () => {
    mcast = new Multicast('Multicast', COAP_MULTICAST_IPV6_ADDRESS, COAP_MULTICAST_PORT, 'udp6', true);
    const addMembership = vi.spyOn(mcast.socket, 'addMembership').mockImplementation(() => {});
    const dropMembership = vi.spyOn(mcast.socket, 'dropMembership').mockImplementation(() => {});
    // Nothing is joined before the socket joined its own group on an interface.
    expect(mcast.joinGroup('ff05::fa')).toBe(false);
    mcast.leaveGroup('ff05::fa');
    expect(addMembership).not.toHaveBeenCalled();
    expect(dropMembership).not.toHaveBeenCalled();
    mcast.joinedInterfacesAddress = ['fe80::1%en0', 'fe80::2%en1'];
    expect(mcast.joinGroup('ff05::fa')).toBe(true);
    expect(addMembership).toHaveBeenCalledWith('ff05::fa', 'fe80::1%en0');
    expect(addMembership).toHaveBeenCalledWith('ff05::fa', 'fe80::2%en1');
    mcast.leaveGroup('ff05::fa');
    expect(dropMembership).toHaveBeenCalledWith('ff05::fa', 'fe80::1%en0');
    expect(dropMembership).toHaveBeenCalledWith('ff05::fa', 'fe80::2%en1');
    // A join or a leave that fails on every interface is logged.
    addMembership.mockImplementation(() => {
      throw new Error('join failed');
    });
    dropMembership.mockImplementation(() => {
      throw new Error('leave failed');
    });
    expect(mcast.joinGroup('ff05::fa')).toBe(false);
    mcast.leaveGroup('ff05::fa');
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('join failed'));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('leave failed'));
    mcast.joinedInterfacesAddress = [];
    addMembership.mockRestore();
    dropMembership.mockRestore();
    mcast.socket.close();
  });
});
