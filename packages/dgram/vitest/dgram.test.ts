/**
 * @file packages/dgram/vitest/dgram.test.ts
 * @description Dgram class test
 * @author Luca Liguori
 */

import os from 'node:os';

import { loggerDebugSpy, loggerLogSpy, originalProcessArgv, originalProcessEnv, setupTest } from '@matterbridge/test-utils/vitest/setup';
import { BLUE, db, LogLevel } from 'node-ansi-logger';

import { Dgram, interfaceZone, isLinkLocalIpv6, onSubnet, receivingZone } from '../src/dgram.js';

// Setup the test environment
await setupTest('Dgram', false);

describe('Dgram', () => {
  let dgram: Dgram;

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

  test('Create the dgram with udp4', async () => {
    process.argv.push('--debug');
    dgram = new Dgram('Dgram', 'udp4');
    expect(dgram.debug).toBe(true);
    expect(dgram.verbose).toBe(false);
    expect(dgram.silent).toBe(false);
    expect(dgram).not.toBeUndefined();
    expect(dgram).toBeInstanceOf(Dgram);
    expect(dgram.socketType).toBe('udp4');
    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Create the dgram with udp6', async () => {
    process.argv.push('--verbose');
    dgram = new Dgram('Dgram', 'udp6');
    expect(dgram.debug).toBe(true);
    expect(dgram.verbose).toBe(true);
    expect(dgram.silent).toBe(false);
    expect(dgram).not.toBeUndefined();
    expect(dgram).toBeInstanceOf(Dgram);
    expect(dgram.socketType).toBe('udp6');
    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Send a message successfully', async () => {
    process.argv.push('--silent');
    dgram = new Dgram('Dgram', 'udp4');
    expect(dgram.debug).toBe(false);
    expect(dgram.verbose).toBe(false);
    expect(dgram.silent).toBe(true);
    const sendSpy = vi.spyOn(dgram.socket, 'send').mockImplementation((...args: any[]) => {
      const callback = args[args.length - 1];
      if (callback) callback(null, args[2]);
    });

    const message = Buffer.from('Hello');
    dgram.send(message, '127.0.0.1', 12345);
    expect(loggerLogSpy).not.toHaveBeenCalledWith(LogLevel.DEBUG, `Socket sent ${BLUE}5${db} bytes to ${BLUE}127.0.0.1${db}:${BLUE}12345${db}`);

    dgram.verbose = true;
    dgram.send(message, '127.0.0.1', 12345);

    expect(sendSpy).toHaveBeenCalledWith(message, 0, message.length, 12345, '127.0.0.1', expect.any(Function));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, `Socket sent ${BLUE}5${db} bytes to ${BLUE}127.0.0.1${db}:${BLUE}12345${db}`);

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Handle error when sending a message', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    dgram.on('error', (error: Error) => {
      dgram.log.error(`Error: ${error.message}`);
    });
    const sendSpy = vi.spyOn(dgram.socket, 'send').mockImplementation((...args: any[]) => {
      const callback = args[args.length - 1];
      if (callback) callback(new Error('Mock send error'), 0);
    });
    const errorSpy = vi.spyOn(dgram, 'onError');
    const message = Buffer.from('Hello');
    dgram.send(message, '127.0.0.1', 12345);

    expect(sendSpy).toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(expect.any(Error));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`Socket failed to send a message:`));

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Handle error when sending a message without error listener', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    const sendSpy = vi.spyOn(dgram.socket, 'send').mockImplementation((...args: any[]) => {
      const callback = args[args.length - 1];
      if (callback) callback(new Error('Mock send error'), 0);
    });
    const errorSpy = vi.spyOn(dgram, 'onError');
    const message = Buffer.from('Hello');
    expect(() => dgram.send(message, '127.0.0.1', 12345)).not.toThrow();

    expect(sendSpy).toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(expect.any(Error));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`Socket failed to send a message:`));

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('should pass a send error to the callback instead of the error event', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    const errorListener = vi.fn();
    dgram.on('error', errorListener);
    vi.spyOn(dgram.socket, 'send').mockImplementation((...args: any[]) => {
      const callback = args[args.length - 1];
      if (callback) callback(new Error('Mock send error'), 0);
    });
    const onErrorSpy = vi.spyOn(dgram, 'onError');
    const callback = vi.fn();
    dgram.send(Buffer.from('Hello'), '127.0.0.1', 12345, callback);

    expect(callback).toHaveBeenCalledWith(expect.objectContaining({ message: 'Mock send error' }));
    expect(errorListener).not.toHaveBeenCalled();
    expect(onErrorSpy).toHaveBeenCalledWith(expect.any(Error));
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.ERROR, expect.stringContaining(`Socket failed to send a message:`));

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('should pass a successful send to the callback before the sent event', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    vi.spyOn(dgram.socket, 'send').mockImplementation((...args: any[]) => {
      const callback = args[args.length - 1];
      if (callback) callback(null, args[2]);
    });
    const order: string[] = [];
    dgram.on('sent', () => order.push('sent'));
    dgram.send(Buffer.from('Hello'), '127.0.0.1', 12345, (error) => order.push(`callback ${error}`));

    expect(order).toEqual(['callback null', 'sent']);

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Handle socket error event', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    dgram.on('error', (error: Error) => {
      dgram.log.error(`Error: ${error.message}`);
    });
    const errorSpy = vi.spyOn(dgram, 'onError');
    const error = new Error('Socket error');

    dgram.socket.emit('error', error);

    expect(errorSpy).toHaveBeenCalledWith(error);

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Handle socket error event without error listener', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    const errorSpy = vi.spyOn(dgram, 'onError');
    const error = new Error('Socket error');

    expect(() => dgram.socket.emit('error', error)).not.toThrow();

    expect(errorSpy).toHaveBeenCalledWith(error);

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Handle socket close event', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    const closeSpy = vi.spyOn(dgram, 'onClose');

    dgram.socket.emit('close');

    expect(closeSpy).toHaveBeenCalled();

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Handle socket connect event', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    const connectSpy = vi.spyOn(dgram, 'onConnect');

    dgram.socket.emit('connect');

    expect(connectSpy).toHaveBeenCalled();

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Handle socket message event', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    const messageSpy = vi.spyOn(dgram, 'onMessage');
    const message = Buffer.from('Hello');
    const rinfo = { address: '127.0.0.1', family: 'IPv4', port: 12345, size: message.length };

    dgram.socket.emit('message', message, rinfo);

    expect(messageSpy).toHaveBeenCalledWith(message, rinfo);

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Handle socket listening event', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    const listeningSpy = vi.spyOn(dgram, 'onListening');
    const address = { address: '127.0.0.1', family: 'IPv4', port: 12345 };

    vi.spyOn(dgram.socket, 'address').mockReturnValue(address);

    dgram.socket.emit('listening');

    expect(listeningSpy).toHaveBeenCalledWith(address);

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get IPv4 broadcast address', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    const broadcastAddress = dgram.getIpv4BroadcastAddress('192.168.1.120', '255.255.255.0');

    expect(broadcastAddress).toBe('192.168.1.255');

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get IPv6 broadcast address', async () => {
    dgram = new Dgram('Dgram', 'udp6');
    const broadcastAddress = dgram.getIpv6BroadcastAddress();

    expect(broadcastAddress).toBe('ff02::1');

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get IPv4 interface address', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      eth0: [{ address: '192.168.1.120', family: 'IPv4', internal: false, netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: null }],
    });

    const ipv4Address = dgram.getIpv4InterfaceAddress('eth0');
    expect(ipv4Address).toBe('192.168.1.120');

    expect(dgram.getIpv4InterfaceAddress('')).toBe('192.168.1.120');

    expect(dgram.getInterfacesNames()).toEqual(['eth0']);
    expect(dgram.getIpv6ScopeId()).toEqual('');

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get IPv4 interface address with no suitable interface', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({});

    expect(() => dgram.getIpv4InterfaceAddress()).toThrow("Didn't find an external IPv4 network interface");

    expect(dgram.getInterfacesNames()).toEqual([]);
    expect(dgram.getIpv6ScopeId()).toEqual('');

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get IPv4 interface address with undefined interfaces', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({ empty: undefined });

    expect(() => dgram.getIpv4InterfaceAddress()).toThrow("Didn't find an external IPv4 network interface");

    expect(dgram.getInterfacesNames()).toEqual([]);
    expect(dgram.getIpv6ScopeId()).toEqual('');

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get IPv4 interface address with interface with internal only addresses', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      internalonly: [{ address: '192.168.1.120', family: 'IPv4', internal: true, netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: null }],
    });

    expect(() => dgram.getIpv4InterfaceAddress('internalonly')).toThrow('Interface internalonly does not have an external IPv4 address');

    expect(dgram.getInterfacesNames()).toEqual(['internalonly']);
    expect(dgram.getIpv6ScopeId()).toEqual('');

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get IPv4 interface address with non existing interface name', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      eth0: [{ address: '192.168.1.120', family: 'IPv4', internal: false, netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: null }],
    });
    dgram.getIpv4InterfaceAddress('NoName');
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.WARN, `Interface "NoName" not found. Using first external IPv4 interface.`);

    expect(dgram.getInterfacesNames()).toEqual(['eth0']);

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get IPv4 interface address with excluded pattern interface', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      wireguard: [{ address: '192.168.1.140', family: 'IPv4', internal: false, netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: null }],
      eth0: [{ address: '192.168.1.120', family: 'IPv4', internal: false, netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: null }],
    });
    expect(dgram.getIpv4InterfaceAddress()).toBe('192.168.1.120');

    expect(dgram.getInterfacesNames()).toEqual(['wireguard', 'eth0']);

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get IPv6 interface address with no suitable interface', async () => {
    dgram = new Dgram('Dgram', 'udp6');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({});

    expect(() => dgram.getIpv6InterfaceAddress()).toThrow("Didn't find an external IPv6 network interface");

    expect(dgram.getInterfacesNames()).toEqual([]);
    expect(dgram.getIpv6ScopeId()).toEqual('');

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get IPv6 interface address with non existing interface name', async () => {
    dgram = new Dgram('Dgram', 'udp6');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      /* oxfmt-ignore */
      eth0: [{ address: 'fd78:cbf8:4939:746:a58f:3de1:74fc:5db9', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', internal: false, scopeid: 0, mac: '00:00:00:00:00:00', cidr: null },
            { address: 'fd78:cbf8:4939:746:18b5:993b:ce2c:a95e', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 0, mac: '00:00:00:00:00:00', cidr: null },
            { address: 'fe80::5a71:b2f6:7bc8:d00b', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 2, mac: '00:00:00:00:00:00', cidr: null }
        ],
    });
    const info = dgram.getIpv6InterfaceAddress('NoName');
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.WARN, `Interface "NoName" not found. Using first external IPv6 interface.`);

    expect(dgram.getInterfacesNames()).toEqual(['eth0']);

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get IPv6 interface address with excluded pattern interface', async () => {
    dgram = new Dgram('Dgram', 'udp6');

    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      /* oxfmt-ignore */
      lo: [{ address: '::1', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: true, scopeid: 0, mac: '00:00:00:00:00:00', cidr: '::1/128' }],
      empty: undefined,
      /* oxfmt-ignore */
      wireguard: [{ address: 'fd78:cbf8:4939:746:a58f:3de1:74fc:5db9', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', internal: false, scopeid: 0, mac: '00:00:00:00:00:00', cidr: null },
            { address: 'fd78:cbf8:4939:746:18b5:993b:ce2c:a95e', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 0, mac: '00:00:00:00:00:00', cidr: null },
            { address: 'fe80::5a71:b2f6:7bc8:d00b', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 2, mac: '00:00:00:00:00:00', cidr: null }
        ],
      /* oxfmt-ignore */
      eth0: [{ address: 'fd78:cbf8:4939:746:a58f:3de1:74fc:5db9', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', internal: false, scopeid: 0, mac: '00:00:00:00:00:00', cidr: null },
            { address: 'fd78:cbf8:4939:746:18b5:993b:ce2c:a95e', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 0, mac: '00:00:00:00:00:00', cidr: null },
            { address: 'fe80::5a71:b2f6:7bc8:d00b', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 2, mac: '00:00:00:00:00:00', cidr: null }
        ],
    });
    expect(dgram.getIpv6InterfaceAddress()).toBe(`fe80::5a71:b2f6:7bc8:d00b%` + (process.platform === 'win32' ? `2` : `eth0`));

    expect(dgram.getInterfacesNames()).toEqual(['lo', 'wireguard', 'eth0']);

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get IPv6 interface address with link-local address', async () => {
    dgram = new Dgram('Dgram', 'udp6');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      /* oxfmt-ignore */
      eth0: [{ address: 'fd78:cbf8:4939:746:a58f:3de1:74fc:5db9', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', internal: false, scopeid: 0, mac: '00:00:00:00:00:00', cidr: null },
            { address: 'fd78:cbf8:4939:746:18b5:993b:ce2c:a95e', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 0, mac: '00:00:00:00:00:00', cidr: null },
            { address: 'fe80::5a71:b2f6:7bc8:d00b', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 2, mac: '00:00:00:00:00:00', cidr: null }
      ],
    });
    const info = dgram.getIpv6InterfaceAddress('');
    expect(info).toBeDefined();
    expect(info).toBe(`fe80::5a71:b2f6:7bc8:d00b%` + (process.platform === 'win32' ? `2` : `eth0`));

    expect(dgram.getInterfacesNames()).toEqual(['eth0']);

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get IPv6 interface address with link-local address no scope id (possible?)', async () => {
    dgram = new Dgram('Dgram', 'udp6');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      /* oxfmt-ignore */
      eth0: [{ address: 'fd78:cbf8:4939:746:a58f:3de1:74fc:5db9', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', internal: false, scopeid: 0, mac: '00:00:00:00:00:00', cidr: null },
            { address: 'fd78:cbf8:4939:746:18b5:993b:ce2c:a95e', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 0, mac: '00:00:00:00:00:00', cidr: null },
            { address: 'fe80::5a71:b2f6:7bc8:d00b', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 0, mac: '00:00:00:00:00:00', cidr: null }
      ],
    });
    const info = dgram.getIpv6InterfaceAddress('');
    expect(info).toBeDefined();
    expect(info).toBe(`fe80::5a71:b2f6:7bc8:d00b`);

    expect(dgram.getInterfacesNames()).toEqual(['eth0']);

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get IPv6 interface address with link-local address on windows', async () => {
    dgram = new Dgram('Dgram', 'udp6');
    const originalPlatformDescriptor = Object.getOwnPropertyDescriptor(process, 'platform');

    Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });

    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      /* oxfmt-ignore */
      eth0: [{ address: 'fd78:cbf8:4939:746:a58f:3de1:74fc:5db9', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', internal: false, scopeid: 0, mac: '00:00:00:00:00:00', cidr: null },
              { address: 'fd78:cbf8:4939:746:18b5:993b:ce2c:a95e', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 0, mac: '00:00:00:00:00:00', cidr: null },
              { address: 'fe80::5a71:b2f6:7bc8:d00b', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 2, mac: '00:00:00:00:00:00', cidr: null }
        ],
    });
    const info = dgram.getIpv6InterfaceAddress('');
    expect(info).toBeDefined();
    expect(info).toBe(`fe80::5a71:b2f6:7bc8:d00b%` + (process.platform === 'win32' ? `2` : `eth0`));
    expect(dgram.getIpv6ScopeId()).toBe('%2');

    expect(dgram.getInterfacesNames()).toEqual(['eth0']);

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
    if (originalPlatformDescriptor) {
      Object.defineProperty(process, 'platform', originalPlatformDescriptor);
    }
  });

  test('Get IPv6 interface address with link-local address on linux', async () => {
    dgram = new Dgram('Dgram', 'udp6');
    const originalPlatformDescriptor = Object.getOwnPropertyDescriptor(process, 'platform');

    Object.defineProperty(process, 'platform', { value: 'linux', configurable: true });

    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      /* oxfmt-ignore */
      eth0: [{ address: 'fd78:cbf8:4939:746:a58f:3de1:74fc:5db9', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', internal: false, scopeid: 0, mac: '00:00:00:00:00:00', cidr: null },
              { address: 'fd78:cbf8:4939:746:18b5:993b:ce2c:a95e', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 0, mac: '00:00:00:00:00:00', cidr: null },
              { address: 'fe80::5a71:b2f6:7bc8:d00b', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 2, mac: '00:00:00:00:00:00', cidr: null }
        ],
    });

    try {
      expect(dgram.getIpv6InterfaceAddress('')).toBe('fe80::5a71:b2f6:7bc8:d00b%eth0');
      expect(dgram.getIpv6ScopeId()).toBe('%eth0');
      expect(dgram.getInterfacesNames()).toEqual(['eth0']);

      await new Promise<void>((resolve) => {
        dgram.on('close', resolve);
        dgram.socket.close();
      });
    } finally {
      if (originalPlatformDescriptor) {
        Object.defineProperty(process, 'platform', originalPlatformDescriptor);
      }
    }
  });

  test('Get IPv6 interface address with global unique local address', async () => {
    dgram = new Dgram('Dgram', 'udp6');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      /* oxfmt-ignore */
      eth0: [
        { address: 'fd78:cbf8:4939:746:18b5:993b:ce2c:a95e', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 0, mac: '00:00:00:00:00:00', cidr: null },
        { address: 'fd78:cbf8:4939:746:a58f:3de1:74fc:5db9', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', internal: false, scopeid: 0, mac: '00:00:00:00:00:00', cidr: null },
      ],
    });
    const info = dgram.getIpv6InterfaceAddress();
    expect(info).toBeDefined();
    expect(info).toBe('fd78:cbf8:4939:746:a58f:3de1:74fc:5db9');

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get IPv6 interface address with unique local address', async () => {
    dgram = new Dgram('Dgram', 'udp6');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      /* oxfmt-ignore */
      eth0: [
        { address: 'fd78:cbf8:4939:746:18b5:993b:ce2c:a95e', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 0, mac: '00:00:00:00:00:00', cidr: null },
      ],
    });
    const info = dgram.getIpv6InterfaceAddress();
    expect(info).toBeDefined();
    expect(info).toBe('fd78:cbf8:4939:746:18b5:993b:ce2c:a95e');

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get IPv6 interface address with no suitable address', async () => {
    dgram = new Dgram('Dgram', 'udp6');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      /* oxfmt-ignore */
      eth0: [
        { address: 'fe78:cbf8:4939:746:18b5:993b:ce2c:a95e', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 0, mac: '00:00:00:00:00:00', cidr: null },
      ],
    });
    expect(() => dgram.getIpv6InterfaceAddress()).toThrow('Interface eth0 does not have a suitable external IPv6 address');

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get interface name from scope ID', async () => {
    dgram = new Dgram('Dgram', 'udp6');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      eth0: [{ address: 'fe80::1', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 2, mac: '00:00:00:00:00:00', cidr: null }],
    });

    const interfaceName = dgram.getInterfaceNameFromScopeId(2);
    expect(interfaceName).toBe('eth0');

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get interface name from invalid scope ID', async () => {
    dgram = new Dgram('Dgram', 'udp6');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      eth0: [{ address: 'fe80::1', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 2, mac: '00:00:00:00:00:00', cidr: null }],
    });

    const interfaceName = dgram.getInterfaceNameFromScopeId(3);
    expect(interfaceName).toBeUndefined();

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get netmask for a valid interface address', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      eth0: [{ address: '192.168.1.120', family: 'IPv4', internal: false, netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: null }],
    });

    const netmask = dgram.getNetmask('192.168.1.120');
    expect(netmask).toBe('255.255.255.0');

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get netmask for an invalid interface address', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      eth0: [{ address: '192.168.1.120', family: 'IPv4', internal: false, netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: null }],
    });

    const netmask = dgram.getNetmask('192.168.1.121');
    expect(netmask).toBeUndefined();

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('List network interfaces', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      eth0: [
        { address: '192.168.1.120', family: 'IPv4', internal: false, netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: null },
        { address: 'fe80::1', family: 'IPv6', internal: false, netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', scopeid: 2, mac: '00:00:00:00:00:00', cidr: null },
      ],
    });

    dgram.listNetworkInterfaces();

    expect(loggerDebugSpy).toHaveBeenCalledTimes(4);
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining('192.168.1.120'));
    expect(loggerDebugSpy).toHaveBeenCalledWith(expect.stringContaining('fe80::1'));

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Handle invalid IPv4 broadcast address inputs', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    // oxlint-disable-next-line unicorn/no-useless-undefined
    const broadcastAddress = dgram.getIpv4BroadcastAddress(undefined, undefined);
    expect(broadcastAddress).toBeUndefined();

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Handle invalid IPv6 broadcast address inputs', async () => {
    dgram = new Dgram('Dgram', 'udp6');
    const broadcastAddress = dgram.getIpv6BroadcastAddress();
    expect(broadcastAddress).toBe('ff02::1');

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Handle socket binding failure', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    const errorSpy = vi.spyOn(dgram, 'onError');
    const bindSpy = vi.spyOn(dgram.socket, 'bind').mockImplementation(() => {
      throw new Error('Bind failed');
    });

    expect(() => dgram.socket.bind()).toThrow('Bind failed');
    expect(bindSpy).toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled(); // Error is not emitted in this case

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get IPv6 scope id skips excluded interfaces', async () => {
    dgram = new Dgram('Dgram', 'udp6');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      wireguard: [{ address: 'fe80::7', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 7, mac: '00:00:00:00:00:00', cidr: null }],
      eth0: [{ address: 'fe80::2', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 2, mac: '00:00:00:00:00:00', cidr: null }],
    });

    expect(dgram.getIpv6ScopeId()).toBe(`%` + (process.platform === 'win32' ? `2` : `eth0`));

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get IPv6 scope id for a specific interface', async () => {
    dgram = new Dgram('Dgram', 'udp6');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      wlan0: [{ address: 'fe80::9', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 9, mac: '00:00:00:00:00:00', cidr: null }],
      eth0: [{ address: 'fe80::2', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 2, mac: '00:00:00:00:00:00', cidr: null }],
    });

    expect(dgram.getIpv6ScopeId('eth0')).toBe(`%` + (process.platform === 'win32' ? `2` : `eth0`));

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get interface name from scope ID with undefined interfaces entry', async () => {
    dgram = new Dgram('Dgram', 'udp6');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      empty: undefined,
      eth0: [{ address: 'fe80::1', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 2, mac: '00:00:00:00:00:00', cidr: null }],
    });

    expect(dgram.getInterfaceNameFromScopeId(2)).toBe('eth0');

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get netmask for a zoned IPv6 interface address', async () => {
    dgram = new Dgram('Dgram', 'udp6');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      eth0: [{ address: 'fe80::1', family: 'IPv6', internal: false, netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', scopeid: 2, mac: '00:00:00:00:00:00', cidr: null }],
    });

    expect(dgram.getNetmask('fe80::1%eth0')).toBe('ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff');

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get netmask skips undefined interface entries', async () => {
    dgram = new Dgram('Dgram', 'udp6');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      empty: undefined,
      eth0: [{ address: 'fe80::1', family: 'IPv6', internal: false, netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', scopeid: 2, mac: '00:00:00:00:00:00', cidr: null }],
    });

    expect(dgram.getNetmask('fe80::1')).toBe('ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff');

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('List network interfaces skips empty entries and logs address without MAC or scope id', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      empty: undefined,
      lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true, netmask: '255.0.0.0', mac: '', cidr: '127.0.0.1/8' }],
    });

    dgram.listNetworkInterfaces();

    expect(loggerDebugSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
    const detailLine = loggerDebugSpy.mock.calls.find(([message]) => typeof message === 'string' && message.includes('127.0.0.1'))?.[0];
    expect(detailLine).toBeDefined();
    expect(detailLine).toContain('internal');
    expect(detailLine).not.toContain('MAC:');
    expect(detailLine).not.toContain('scopeid:');

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get IPv4 interface address scans past non-external entries before selecting an interface', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      lo: [
        { address: '127.0.0.1', family: 'IPv4', internal: true, netmask: '255.0.0.0', mac: '00:00:00:00:00:00', cidr: '127.0.0.1/8' },
        { address: '::1', family: 'IPv6', internal: true, netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', scopeid: 0, mac: '00:00:00:00:00:00', cidr: '::1/128' },
      ],
      eth0: [
        { address: 'fe80::1', family: 'IPv6', internal: false, netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', scopeid: 2, mac: '00:00:00:00:00:00', cidr: null },
        { address: '192.168.1.120', family: 'IPv4', internal: false, netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: null },
      ],
      eth1: [{ address: '192.168.1.121', family: 'IPv4', internal: false, netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: null }],
    });

    expect(dgram.getIpv4InterfaceAddress()).toBe('192.168.1.120');

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Get IPv6 interface address uses the provided existing interface without scanning others', async () => {
    dgram = new Dgram('Dgram', 'udp6');
    vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      wireguard: [{ address: 'fe80::7', netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', family: 'IPv6', internal: false, scopeid: 7, mac: '00:00:00:00:00:00', cidr: null }],
      eth0: [
        { address: 'fd78:cbf8:4939:746:a58f:3de1:74fc:5db9', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', internal: false, scopeid: 0, mac: '00:00:00:00:00:00', cidr: null },
      ],
    });

    expect(dgram.getIpv6InterfaceAddress('eth0')).toBe('fd78:cbf8:4939:746:a58f:3de1:74fc:5db9');

    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });

  test('Log the received message bytes in verbose mode', async () => {
    dgram = new Dgram('Dgram', 'udp4');
    dgram.verbose = true;
    const message = Buffer.from('Hello');
    const rinfo = { address: '127.0.0.1', family: 'IPv4', port: 12345, size: message.length };
    dgram.socket.emit('message', message, rinfo);
    expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.DEBUG, expect.stringContaining('bytes from'));
    await new Promise<void>((resolve) => {
      dgram.on('close', resolve);
      dgram.socket.close();
    });
  });
});

describe('Dgram address helpers', () => {
  const platform = process.platform;
  const ipv4Info = (address: string, cidr: string | null = `${address}/24`, internal = false): os.NetworkInterfaceInfo => ({
    address,
    netmask: '255.255.255.0',
    family: 'IPv4',
    mac: '00:00:00:00:00:00',
    internal,
    cidr,
  });
  const ipv6Info = (address: string, scopeid = 7): os.NetworkInterfaceInfo => ({
    address,
    netmask: 'ffff:ffff:ffff:ffff::',
    family: 'IPv6',
    mac: '00:00:00:00:00:00',
    internal: false,
    cidr: `${address.split('%')[0]}/64`,
    scopeid,
  });

  /**
   * Sets the platform and the local network interfaces until the end of the test.
   *
   * @param {NodeJS.Platform} value - The platform.
   * @param {NodeJS.Dict<os.NetworkInterfaceInfo[]>} interfaces - The interfaces.
   */
  function mockHost(value: NodeJS.Platform, interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]>): void {
    Object.defineProperty(process, 'platform', { value, configurable: true });
    vi.spyOn(os, 'networkInterfaces').mockReturnValue(interfaces);
  }

  afterEach(() => {
    Object.defineProperty(process, 'platform', { value: platform, configurable: true });
    vi.restoreAllMocks();
  });

  test('should tell the link-local addresses of fe80::/10 from the others', () => {
    expect(isLinkLocalIpv6('fe80::1')).toBe(true);
    expect(isLinkLocalIpv6('FEBF:0:0:0:0:0:0:1')).toBe(true);
    expect(isLinkLocalIpv6('fec0::1')).toBe(false);
    expect(isLinkLocalIpv6('fd00::1')).toBe(false);
    expect(isLinkLocalIpv6('192.168.1.1')).toBe(false);
  });

  test('should format the zone of an interface with its name, or with its index on Windows', () => {
    Object.defineProperty(process, 'platform', { value: 'linux', configurable: true });
    expect(interfaceZone('eth7', 7)).toBe('%eth7');
    Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
    expect(interfaceZone('eth7', 7)).toBe('%7');
  });

  test('should match an address with the subnet of an interface address of the same family, with or without zone', () => {
    expect(onSubnet('fe80::1234', ipv6Info('fe80::2%en0'))).toBe(true);
    expect(onSubnet('2001:db8::5', ipv6Info('2001:db8::2'))).toBe(true);
    expect(onSubnet('2001:db9::5', ipv6Info('2001:db8::2'))).toBe(false);
    expect(onSubnet('192.168.1.99', ipv6Info('2001:db8::2'))).toBe(false);
    expect(onSubnet('192.168.1.99', { ...ipv6Info('2001:db8::2'), cidr: null })).toBe(false);
    expect(onSubnet('not:an:address', ipv6Info('2001:db8::2'))).toBe(false);
  });

  test('should return the zone of the sender when it has one', () => {
    mockHost('linux', {});
    expect(receivingZone('fe80::1234%en5')).toBe('%en5');
    expect(receivingZone('fe80::1234%en5', 'eth0')).toBe('%en5');
    expect(os.networkInterfaces).not.toHaveBeenCalled();
  });

  test('should return the bound interface when the sender has no zone', () => {
    mockHost('linux', {});
    expect(receivingZone('192.168.1.99', 'eth0')).toBe('%eth0');
    expect(receivingZone('2001:db8::5', 'eth0')).toBe('%eth0');
  });

  test('should return the only interface whose subnet holds the sender when no interface is bound', () => {
    mockHost('linux', {
      lo0: [ipv4Info('192.168.1.1', '192.168.1.1/24', true)],
      eth7: [ipv4Info('192.168.1.2'), ipv6Info('fe80::2', 7)],
      eth8: [ipv4Info('10.0.0.2', null), ipv6Info('2001:db8::2', 8)],
      eth9: [ipv4Info('172.16.5.2', '172.16.5.2/22')],
      eth10: undefined,
    });
    expect(receivingZone('192.168.1.99')).toBe('%eth7');
    expect(receivingZone('2001:db8::5')).toBe('%eth8');
    expect(receivingZone('172.16.7.99')).toBe('%eth9');
    expect(receivingZone('172.16.8.99')).toBeUndefined();
    expect(receivingZone('10.0.0.99')).toBeUndefined();
  });

  test('should return undefined when no interface or more than one holds the sender', () => {
    mockHost('linux', { eth7: [ipv4Info('192.168.1.2')], eth8: [ipv4Info('192.168.1.3')] });
    expect(receivingZone('192.168.1.99')).toBeUndefined();
    expect(receivingZone('10.0.0.99')).toBeUndefined();
    expect(receivingZone('not an address')).toBeUndefined();
  });

  test('should return the interface index on Windows, and undefined without an IPv6 index', () => {
    mockHost('win32', { eth7: [ipv4Info('192.168.1.2'), ipv6Info('fe80::2', 7)], eth8: [ipv4Info('10.0.0.2')] });
    expect(receivingZone('192.168.1.99')).toBe('%7');
    expect(receivingZone('192.168.1.99', 'eth7')).toBe('%7');
    expect(receivingZone('10.0.0.99')).toBeUndefined();
    expect(receivingZone('192.168.1.99', 'missing')).toBeUndefined();
    expect(receivingZone('fe80::1234%7')).toBe('%7');
  });
});
