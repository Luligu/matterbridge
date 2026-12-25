/**
 * @file packages/dgram/buntest/coap.test.ts
 * @description Coap class test
 * @author Luca Liguori
 */

import { afterAll, afterEach, beforeEach, describe, expect, it, type Mock, spyOn, vi } from 'bun:test';
import dgram from 'node:dgram';

import { loggerLogSpy, resetTest, setupTest } from '@matterbridge/test-utils/buntest/setup';
import { GREEN, LogLevel, nf } from 'node-ansi-logger';

import { Coap, COAP_OPTION_URI_PATH, COAP_OPTION_URI_QUERY, type CoapMessage, COIOT_OPTION_DEVID, COIOT_OPTION_SERIAL, COIOT_OPTION_VALIDITY } from '../src/coap.js';
import { COAP_MULTICAST_IPV4_ADDRESS, COAP_MULTICAST_PORT } from '../src/multicast.js';

/** A fake whose methods are bun:test mocks, typed like the object it stands in for. */
type Mocked<T> = { [K in keyof T]: T[K] extends (...args: any[]) => any ? Mock<T[K]> : T[K] } & T;

// Mocks AnsiLogger.prototype.log and the console methods, and sets process.argv to ['bun', NAME].
await setupTest('CoapTest');

describe('Coap', () => {
  let coap: Coap;
  let mockSocket: Mocked<dgram.Socket>;

  beforeEach(() => {
    // Mock dgram.createSocket
    mockSocket = {
      bind: vi.fn<() => dgram.Socket>(),
      addMembership: vi.fn<() => dgram.Socket>(),
      setMulticastTTL: vi.fn<() => dgram.Socket>(),
      setBroadcast: vi.fn<() => dgram.Socket>(),
      setMulticastLoopback: vi.fn<() => dgram.Socket>(),
      setMulticastInterface: vi.fn<() => dgram.Socket>(),
      on: vi.fn<() => dgram.Socket>(),
      off: vi.fn<() => dgram.Socket>(),
      close: vi.fn<(callback?: () => void) => dgram.Socket>(),
      send: vi.fn<
        (
          msg: string | Uint8Array | readonly Uint8Array[],
          offset: number,
          length: number,
          port: number,
          address: string,
          callback?: (error: Error | null, bytes?: number) => void,
        ) => void
      >((msg, offset, length, port, address, callback) => {
        // Call the callback to simulate successful send
        if (callback) callback(null, length);
      }),
      address: vi.fn<() => ReturnType<dgram.Socket['address']>>(() => ({ address: '127.0.0.1', family: 'IPv4', port: 5683 })),
    } as unknown as Mocked<dgram.Socket>;

    spyOn(dgram, 'createSocket').mockReturnValue(mockSocket);

    coap = new Coap('test-coap', COAP_MULTICAST_IPV4_ADDRESS, COAP_MULTICAST_PORT, 'udp4', true);

    spyOn(coap.log, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  afterAll(() => {
    vi.restoreAllMocks();
    resetTest();
  });

  it('constructor udp4', () => {
    const coap = new Coap('test-coap', COAP_MULTICAST_IPV4_ADDRESS, COAP_MULTICAST_PORT, 'udp4');
    expect(dgram.createSocket).toHaveBeenCalledWith({ reuseAddr: true, type: 'udp4' });
  });

  it('constructor udp6', () => {
    const coap = new Coap('test-coap', COAP_MULTICAST_IPV4_ADDRESS, COAP_MULTICAST_PORT, 'udp6');
    expect(dgram.createSocket).toHaveBeenCalledWith({ reuseAddr: true, type: 'udp6' });
  });

  describe('decodeCoapMessage', () => {
    it('should decode a simple CoAP message', () => {
      // Create a simple CoAP message: Version 1, Type CON, Token Length 0, Code GET, Message ID 1234
      const buffer = Buffer.from([
        0x40, // Version 1, Type 0 (CON), Token Length 0
        0x01, // Code 1 (GET)
        0x04,
        0xd2, // Message ID 1234
      ]);

      const result = coap.decodeCoapMessage(buffer);

      expect(result.version).toBe(1);
      expect(result.type).toBe(0);
      expect(result.tokenLength).toBe(0);
      expect(result.code).toBe(1);
      expect(result.messageId).toBe(1234);
      expect(result.token).toEqual(Buffer.alloc(0));
      expect(result.options).toEqual([]);
      expect(result.payload).toBeUndefined();
    });

    it('should decode a CoAP message with token', () => {
      const buffer = Buffer.from([
        0x44, // Version 1, Type 0 (CON), Token Length 4
        0x01, // Code 1 (GET)
        0x04,
        0xd2, // Message ID 1234
        0x01,
        0x02,
        0x03,
        0x04, // Token
      ]);

      const result = coap.decodeCoapMessage(buffer);

      expect(result.tokenLength).toBe(4);
      expect(result.token).toEqual(Buffer.from([0x01, 0x02, 0x03, 0x04]));
    });

    it('should decode a CoAP message with options', () => {
      const buffer = Buffer.from([
        0x40, // Version 1, Type 0 (CON), Token Length 0
        0x01, // Code 1 (GET)
        0x04,
        0xd2, // Message ID 1234
        0xb4, // Option: Delta 11 (URI_PATH), Length 4
        0x74,
        0x65,
        0x73,
        0x74, // Option value: "test"
      ]);

      const result = coap.decodeCoapMessage(buffer);

      expect(result.options).toHaveLength(1);
      expect(result.options[0].number).toBe(11);
      expect(result.options[0].value.toString()).toBe('test');
    });

    it('should decode a CoAP message with payload', () => {
      const buffer = Buffer.from([
        0x40, // Version 1, Type 0 (CON), Token Length 0
        0x01, // Code 1 (GET)
        0x04,
        0xd2, // Message ID 1234
        0xff, // Payload marker
        0x48,
        0x65,
        0x6c,
        0x6c,
        0x6f, // Payload: "Hello"
      ]);

      const result = coap.decodeCoapMessage(buffer);

      expect(result.payload).toEqual(Buffer.from('Hello'));
    });

    it('should decode a CoAP message with extended option delta (13)', () => {
      const buffer = Buffer.from([
        0x40, // Version 1, Type 0 (CON), Token Length 0
        0x01, // Code 1 (GET)
        0x04,
        0xd2, // Message ID 1234
        0xd0, // Option: Delta 13 (extended), Length 0
        0x01, // Extended delta: 1 + 13 = 14
      ]);

      const result = coap.decodeCoapMessage(buffer);

      expect(result.options).toHaveLength(1);
      expect(result.options[0].number).toBe(14);
    });

    it('should decode a CoAP message with extended option delta (14)', () => {
      const buffer = Buffer.from([
        0x40, // Version 1, Type 0 (CON), Token Length 0
        0x01, // Code 1 (GET)
        0x04,
        0xd2, // Message ID 1234
        0xe0, // Option: Delta 14 (extended), Length 0
        0x01,
        0x00, // Extended delta: 256 + 269 = 525
      ]);

      const result = coap.decodeCoapMessage(buffer);

      expect(result.options).toHaveLength(1);
      expect(result.options[0].number).toBe(525);
    });

    it('should decode a CoAP message with extended option length (13)', () => {
      const buffer = Buffer.from([
        0x40, // Version 1, Type 0 (CON), Token Length 0
        0x01, // Code 1 (GET)
        0x04,
        0xd2, // Message ID 1234
        0x1d, // Option: Delta 1, Length 13 (extended)
        0x01, // Extended length: 1 + 13 = 14
        ...Array(14).fill(0x41), // 14 bytes of 'A'
      ]);

      const result = coap.decodeCoapMessage(buffer);

      expect(result.options).toHaveLength(1);
      expect(result.options[0].value).toHaveLength(14);
    });

    it('should decode a CoAP message with extended option length (14)', () => {
      const buffer = Buffer.from([
        0x40, // Version 1, Type 0 (CON), Token Length 0
        0x01, // Code 1 (GET)
        0x04,
        0xd2, // Message ID 1234
        0x1e, // Option: Delta 1, Length 14 (extended)
        0x01,
        0x00, // Extended length: 256 + 269 = 525
        ...Array(525).fill(0x41), // 525 bytes of 'A'
      ]);

      const result = coap.decodeCoapMessage(buffer);

      expect(result.options).toHaveLength(1);
      expect(result.options[0].value).toHaveLength(525);
    });

    it('should throw error for message too short', () => {
      const buffer = Buffer.from([0x40, 0x01]); // Only 2 bytes

      expect(() => coap.decodeCoapMessage(buffer)).toThrow('Message too short to be a valid CoAP message');
    });

    it('should throw error for token length exceeding message length', () => {
      const buffer = Buffer.from([
        0x48, // Version 1, Type 0 (CON), Token Length 8
        0x01, // Code 1 (GET)
        0x04,
        0xd2, // Message ID 1234
        0x01,
        0x02, // Only 2 bytes for token instead of 8
      ]);

      expect(() => coap.decodeCoapMessage(buffer)).toThrow('Message too short for the token length specified');
    });

    it('should throw error for reserved option delta (15)', () => {
      const buffer = Buffer.from([
        0x40, // Version 1, Type 0 (CON), Token Length 0
        0x01, // Code 1 (GET)
        0x04,
        0xd2, // Message ID 1234
        0xf0, // Option: Delta 15 (reserved), Length 0
      ]);

      expect(() => coap.decodeCoapMessage(buffer)).toThrow('Reserved option delta value encountered');
    });

    it('should throw error for reserved option length (15)', () => {
      const buffer = Buffer.from([
        0x40, // Version 1, Type 0 (CON), Token Length 0
        0x01, // Code 1 (GET)
        0x04,
        0xd2, // Message ID 1234
        0x1f, // Option: Delta 1, Length 15 (reserved)
      ]);

      expect(() => coap.decodeCoapMessage(buffer)).toThrow('Reserved option length value encountered');
    });

    it('should throw error for invalid extended option delta (insufficient bytes)', () => {
      const buffer = Buffer.from([
        0x40, // Version 1, Type 0 (CON), Token Length 0
        0x01, // Code 1 (GET)
        0x04,
        0xd2, // Message ID 1234
        0xd0, // Option: Delta 13 (extended), Length 0
        // Missing extended delta byte
      ]);

      expect(() => coap.decodeCoapMessage(buffer)).toThrow('Invalid extended option delta');
    });

    it('should throw error for invalid extended option delta (14, insufficient bytes)', () => {
      const buffer = Buffer.from([
        0x40, // Version 1, Type 0 (CON), Token Length 0
        0x01, // Code 1 (GET)
        0x04,
        0xd2, // Message ID 1234
        0xe0, // Option: Delta 14 (extended), Length 0
        0x01, // Only 1 byte instead of 2
      ]);

      expect(() => coap.decodeCoapMessage(buffer)).toThrow('Invalid extended option delta');
    });

    it('should throw error for invalid extended option length (insufficient bytes)', () => {
      const buffer = Buffer.from([
        0x40, // Version 1, Type 0 (CON), Token Length 0
        0x01, // Code 1 (GET)
        0x04,
        0xd2, // Message ID 1234
        0x1d, // Option: Delta 1, Length 13 (extended)
        // Missing extended length byte
      ]);

      expect(() => coap.decodeCoapMessage(buffer)).toThrow('Invalid extended option length');
    });

    it('should throw error for invalid extended option length (14, insufficient bytes)', () => {
      const buffer = Buffer.from([
        0x40, // Version 1, Type 0 (CON), Token Length 0
        0x01, // Code 1 (GET)
        0x04,
        0xd2, // Message ID 1234
        0x1e, // Option: Delta 1, Length 14 (extended)
        0x01, // Only 1 byte instead of 2
      ]);

      expect(() => coap.decodeCoapMessage(buffer)).toThrow('Invalid extended option length');
    });

    it('should throw error when option length exceeds message length', () => {
      const buffer = Buffer.from([
        0x40, // Version 1, Type 0 (CON), Token Length 0
        0x01, // Code 1 (GET)
        0x04,
        0xd2, // Message ID 1234
        0x15, // Option: Delta 1, Length 5
        0x01,
        0x02, // Only 2 bytes instead of 5
      ]);

      expect(() => coap.decodeCoapMessage(buffer)).toThrow('Option length exceeds message length');
    });
  });

  describe('encodeCoapMessage', () => {
    it('should encode a simple CoAP message', () => {
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 0,
        code: 1,
        messageId: 1234,
        token: Buffer.alloc(0),
        options: [],
      };

      const result = coap.encodeCoapMessage(message);

      expect(result).toEqual(Buffer.from([0x40, 0x01, 0x04, 0xd2]));
    });

    it('should encode a CoAP message with token', () => {
      const token = Buffer.from([0x01, 0x02, 0x03, 0x04]);
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 4,
        code: 1,
        messageId: 1234,
        token,
        options: [],
      };

      const result = coap.encodeCoapMessage(message);

      expect(result).toEqual(Buffer.from([0x44, 0x01, 0x04, 0xd2, 0x01, 0x02, 0x03, 0x04]));
    });

    it('should encode a CoAP message with options', () => {
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 0,
        code: 1,
        messageId: 1234,
        token: Buffer.alloc(0),
        options: [{ number: 11, value: Buffer.from('test') }],
      };

      const result = coap.encodeCoapMessage(message);

      expect(result).toEqual(Buffer.from([0x40, 0x01, 0x04, 0xd2, 0xb4, 0x74, 0x65, 0x73, 0x74]));
    });

    it('should encode a CoAP message with payload', () => {
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 0,
        code: 1,
        messageId: 1234,
        token: Buffer.alloc(0),
        options: [],
        payload: Buffer.from('Hello'),
      };

      const result = coap.encodeCoapMessage(message);

      expect(result).toEqual(Buffer.from([0x40, 0x01, 0x04, 0xd2, 0xff, 0x48, 0x65, 0x6c, 0x6c, 0x6f]));
    });

    it('should handle undefined token by using empty buffer (line 304)', () => {
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 0,
        code: 1,
        messageId: 1234,
        token: undefined as any, // Simulating undefined token
        options: [],
      };

      const result = coap.encodeCoapMessage(message);

      // Should successfully encode with empty token (Buffer.alloc(0))
      expect(result).toBeDefined();
      expect(result[0]).toBe(0x40); // Version 1, Type 0, Token Length 0
      expect(result[1]).toBe(0x01); // Code 1
      expect(result[2]).toBe(0x04); // Message ID high byte
      expect(result[3]).toBe(0xd2); // Message ID low byte
    });

    it('should handle null token by using empty buffer (line 304)', () => {
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 0,
        code: 1,
        messageId: 1234,
        token: null as any, // Simulating null token
        options: [],
      };

      const result = coap.encodeCoapMessage(message);

      // Should successfully encode with empty token (Buffer.alloc(0))
      expect(result).toBeDefined();
      expect(result[0]).toBe(0x40); // Version 1, Type 0, Token Length 0
      expect(result[1]).toBe(0x01); // Code 1
      expect(result[2]).toBe(0x04); // Message ID high byte
      expect(result[3]).toBe(0xd2); // Message ID low byte
    });

    it('should encode options in sorted order', () => {
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 0,
        code: 1,
        messageId: 1234,
        token: Buffer.alloc(0),
        options: [
          { number: 15, value: Buffer.from('b') },
          { number: 11, value: Buffer.from('a') },
        ],
      };

      const result = coap.encodeCoapMessage(message);

      // Should encode option 11 first, then option 15 (delta 4)
      expect(result[4]).toBe(0xb1); // Option 11, length 1
      expect(result[5]).toBe(0x61); // 'a'
      expect(result[6]).toBe(0x41); // Option delta 4, length 1
      expect(result[7]).toBe(0x62); // 'b'
    });

    it('should throw error for token length exceeding 8 bytes', () => {
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 9,
        code: 1,
        messageId: 1234,
        token: Buffer.alloc(9),
        options: [],
      };

      expect(() => coap.encodeCoapMessage(message)).toThrow('Token length cannot exceed 8 bytes');
    });

    it('should encode message with extended option delta (13)', () => {
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 0,
        code: 1,
        messageId: 1234,
        token: Buffer.alloc(0),
        options: [{ number: 14, value: Buffer.from('test') }], // Delta 14 requires extended encoding
      };

      const result = coap.encodeCoapMessage(message);

      // First option has delta 14, which requires extended encoding (13 + 1)
      expect(result[4]).toBe(0xd4); // Delta 13 (extended), Length 4
      expect(result[5]).toBe(0x01); // Extended delta: 14 - 13 = 1
    });

    it('should encode message with extended option delta (14)', () => {
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 0,
        code: 1,
        messageId: 1234,
        token: Buffer.alloc(0),
        options: [{ number: 300, value: Buffer.from('test') }], // Delta 300 requires extended encoding (14)
      };

      const result = coap.encodeCoapMessage(message);

      // Option has delta 300, which requires extended encoding (269 + 31)
      expect(result[4]).toBe(0xe4); // Delta 14 (extended), Length 4
      expect(result[5]).toBe(0x00); // Extended delta high byte
      expect(result[6]).toBe(0x1f); // Extended delta low byte: 300 - 269 = 31
    });

    it('should encode message with extended option length (13)', () => {
      const longValue = Buffer.alloc(20, 0x41); // 20 bytes of 'A'
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 0,
        code: 1,
        messageId: 1234,
        token: Buffer.alloc(0),
        options: [{ number: 11, value: longValue }],
      };

      const result = coap.encodeCoapMessage(message);

      // Option has length 20, which requires extended encoding (13 + 7)
      expect(result[4]).toBe(0xbd); // Delta 11, Length 13 (extended)
      expect(result[5]).toBe(0x07); // Extended length: 20 - 13 = 7
    });

    it('should encode message with extended option length (14)', () => {
      const veryLongValue = Buffer.alloc(300, 0x41); // 300 bytes
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 0,
        code: 1,
        messageId: 1234,
        token: Buffer.alloc(0),
        options: [{ number: 11, value: veryLongValue }],
      };

      const result = coap.encodeCoapMessage(message);

      // Option has length 300, which requires extended encoding (269 + 31)
      expect(result[4]).toBe(0xbe); // Delta 11, Length 14 (extended)
      expect(result[5]).toBe(0x00); // Extended length high byte
      expect(result[6]).toBe(0x1f); // Extended length low byte: 300 - 269 = 31
    });
  });

  describe('coapTypeToString', () => {
    it('should convert type numbers to strings', () => {
      expect(coap.coapTypeToString(0)).toBe('Confirmable (CON)');
      expect(coap.coapTypeToString(1)).toBe('Non-confirmable (NON)');
      expect(coap.coapTypeToString(2)).toBe('Acknowledgement (ACK)');
      expect(coap.coapTypeToString(3)).toBe('Reset (RST)');
      expect(coap.coapTypeToString(99)).toBe('Unknown Type (99)');
    });
  });

  describe('coapCodeToString', () => {
    it('should convert code numbers to strings', () => {
      expect(coap.coapCodeToString(1)).toBe('0.01'); // GET
      expect(coap.coapCodeToString(2)).toBe('0.02'); // POST
      expect(coap.coapCodeToString(3)).toBe('0.03'); // PUT
      expect(coap.coapCodeToString(4)).toBe('0.04'); // DELETE
      expect(coap.coapCodeToString(69)).toBe('2.05'); // Content
      expect(coap.coapCodeToString(132)).toBe('4.04'); // Not Found
      expect(coap.coapCodeToString(160)).toBe('5.00'); // Internal Server Error
    });
  });

  describe('sendRequest', () => {
    it('should send a CoAP request', () => {
      const options = [{ number: COAP_OPTION_URI_PATH, value: Buffer.from('test') }];
      const payload = { test: 'data' };
      const token = 'abcd';

      coap.sendRequest(1234, options, payload, token, '192.168.1.100', 5683);

      expect(mockSocket.send).toHaveBeenCalled();
      const sendCall = mockSocket.send.mock.calls[0] as any[];
      // socket.send(msg, offset, length, port, address, callback)
      expect(sendCall[3]).toBe(5683); // port is at index 3
      expect(sendCall[4]).toBe('192.168.1.100'); // address is at index 4
    });

    it('should use default multicast address and port when not specified', () => {
      // oxlint-disable-next-line unicorn/no-useless-undefined
      coap.sendRequest(1234, [], undefined, undefined, undefined, undefined);

      expect(mockSocket.send).toHaveBeenCalled();
      const sendCall = mockSocket.send.mock.calls[0] as any[];
      // socket.send(msg, offset, length, port, address, callback)
      expect(sendCall[3]).toBe(COAP_MULTICAST_PORT); // port is at index 3
      expect(sendCall[4]).toBe(COAP_MULTICAST_IPV4_ADDRESS); // address is at index 4
    });
  });

  describe('request', () => {
    const sentMessage = (index = 0): CoapMessage => coap.decodeCoapMessage((mockSocket.send.mock.calls[index] as any[])[0] as Buffer);
    const reply = (request: CoapMessage, address: string, code = 69, token = request.token): void => {
      const message = coap.encodeCoapMessage({ version: 1, type: 1, tokenLength: token.length, code, messageId: 1, token, options: [], payload: Buffer.from('{"ok":true}') });
      coap.onMessage(message, { address, family: 'IPv4', port: COAP_MULTICAST_PORT, size: message.length });
    };

    it('should resolve a unicast request with the first response from the destination', async () => {
      const promise = coap.request({ path: ['cit', 's'], address: '192.168.1.100', timeout: 1000 });
      const sendCall = mockSocket.send.mock.calls[0] as any[];
      expect(sendCall[3]).toBe(COAP_MULTICAST_PORT);
      expect(sendCall[4]).toBe('192.168.1.100');
      const request = sentMessage();
      expect(request.type).toBe(1);
      expect(request.code).toBe(1);
      expect(request.token.length).toBe(4);
      expect(request.options.map((option) => option.value.toString())).toEqual(['cit', 's']);

      reply(request, '192.168.1.200'); // Wrong sender
      reply(request, '192.168.1.100', 69, Buffer.from('ffffffff', 'hex')); // Wrong token
      reply(request, '192.168.1.100', 1); // A request, not a response
      reply(request, '::ffff:192.168.1.100');

      const responses = await promise;
      expect(responses).toHaveLength(1);
      expect(responses[0].rinfo.address).toBe('::ffff:192.168.1.100');
      expect(responses[0].message.code).toBe(69);
      expect(JSON.parse(responses[0].message.payload?.toString() ?? '')).toEqual({ ok: true });
    });

    it('should encode the query arguments as Uri-Query options after the Uri-Path options', async () => {
      const promise = coap.request({ path: ['.well-known', 'core'], query: ['rt=temperature', 'if=sensor'], timeout: 10 });
      const request = sentMessage();
      expect(request.options.map((option) => [option.number, option.value.toString()])).toEqual([
        [COAP_OPTION_URI_PATH, '.well-known'],
        [COAP_OPTION_URI_PATH, 'core'],
        [COAP_OPTION_URI_QUERY, 'rt=temperature'],
        [COAP_OPTION_URI_QUERY, 'if=sensor'],
      ]);
      expect(await promise).toEqual([]);
    });

    it('should reject a unicast request when no response arrives within the timeout', async () => {
      await expect(coap.request({ address: '192.168.1.100', port: 5684, timeout: 10 })).rejects.toThrow('CoAP request to 192.168.1.100:5684 timed out after 10 ms');
    });

    it('should collect all the responses of a multicast request until the timeout', async () => {
      const promise = coap.request({ path: ['cit', 'd'], payload: { query: 1 }, timeout: 50 });
      const sendCall = mockSocket.send.mock.calls[0] as any[];
      expect(sendCall[4]).toBe(COAP_MULTICAST_IPV4_ADDRESS);
      const request = sentMessage();
      expect(JSON.parse(request.payload?.toString() ?? '')).toEqual({ query: 1 });
      reply(request, '192.168.1.101');
      reply(request, '192.168.1.102');

      const responses = await promise;
      expect(responses.map((response) => response.rinfo.address)).toEqual(['192.168.1.101', '192.168.1.102']);
    });

    it('should treat a multicast destination address as a multicast request', async () => {
      expect(await coap.request({ address: '224.0.1.188', timeout: 10 })).toEqual([]);
      expect(await coap.request({ address: 'ff05::fd', timeout: 10 })).toEqual([]);
    });

    it('should reject without sending when the signal is already aborted', async () => {
      const controller = new AbortController();
      controller.abort(new Error('aborted before'));
      await expect(coap.request({ address: '192.168.1.100', signal: controller.signal })).rejects.toThrow('aborted before');
      expect(mockSocket.send).not.toHaveBeenCalled();
    });

    it('should reject pending unicast and multicast requests when the signal aborts', async () => {
      const controller = new AbortController();
      const unicast = coap.request({ address: '192.168.1.100', timeout: 1000, signal: controller.signal });
      const multicast = coap.request({ timeout: 1000, signal: controller.signal });
      reply(sentMessage(1), '192.168.1.101');
      const settled = Promise.allSettled([unicast, multicast]);
      controller.abort(new Error('aborted while pending'));
      const results = await settled;
      expect(results.map((result) => (result.status === 'rejected' ? (result.reason as Error).message : result.status))).toEqual([
        'aborted while pending',
        'aborted while pending',
      ]);
    });

    it('should remove the abort listener when the request settles', async () => {
      const controller = new AbortController();
      const removeEventListener = spyOn(controller.signal, 'removeEventListener');
      const promise = coap.request({ address: '192.168.1.100', timeout: 1000, signal: controller.signal });
      reply(sentMessage(), '192.168.1.100');
      expect(await promise).toHaveLength(1);
      expect(removeEventListener).toHaveBeenCalledWith('abort', expect.any(Function));
      controller.abort();
    });

    it('should reject when the send fails', async () => {
      mockSocket.send.mockImplementationOnce(((...args: any[]) => (args[5] as (error: Error | null) => void)(new Error('send failed'))) as any);
      const errorListener = vi.fn();
      coap.on('error', errorListener);
      await expect(coap.request({ address: '192.168.1.100', timeout: 1000 })).rejects.toThrow('send failed');
      expect(errorListener).not.toHaveBeenCalled();
    });

    it('should reject when the send throws', async () => {
      mockSocket.send.mockImplementationOnce(() => {
        throw new Error('send throws');
      });
      await expect(coap.request({ timeout: 1000 })).rejects.toThrow('send throws');
    });

    it('should reject when the message cannot be encoded', async () => {
      await expect(coap.request({ options: [{ number: 70000, value: Buffer.alloc(0) }] })).rejects.toThrow();
      expect(mockSocket.send).not.toHaveBeenCalled();
    });

    it('should reject the pending requests when the socket is stopped', async () => {
      const promise = coap.request({ timeout: 1000 });
      coap.stop();
      await expect(promise).rejects.toThrow('CoAP socket stopped');
    });
  });

  describe('onMessage', () => {
    beforeEach(() => {
      spyOn(console, 'log').mockImplementation(() => {});
      spyOn(coap, 'onCoapMessage').mockImplementation(() => {});
      spyOn(coap, 'logCoapMessage').mockImplementation(() => {});
    });

    it('should process valid CoAP message', () => {
      const buffer = Buffer.from([0x40, 0x01, 0x04, 0xd2]);
      const rinfo: dgram.RemoteInfo = { address: '192.168.1.100', port: 5683, family: 'IPv4', size: 4 };

      coap.onMessage(buffer, rinfo);

      expect(coap.onCoapMessage).toHaveBeenCalled();
      expect(coap.logCoapMessage).toHaveBeenCalled();
    });

    it('should handle invalid CoAP message', () => {
      const buffer = Buffer.from([0x40]); // Too short
      const rinfo: dgram.RemoteInfo = { address: '192.168.1.100', port: 5683, family: 'IPv4', size: 1 };

      coap.onMessage(buffer, rinfo);

      expect(coap.onCoapMessage).not.toHaveBeenCalled();
      expect(coap.logCoapMessage).not.toHaveBeenCalled();
    });
  });

  describe('onCoapMessage', () => {
    beforeEach(() => {
      spyOn(console, 'log').mockImplementation(() => {});
    });

    it('should handle CoAP message and log debug information', () => {
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 4,
        code: 1,
        messageId: 1234,
        token: Buffer.from([0x01, 0x02, 0x03, 0x04]),
        options: [{ number: COAP_OPTION_URI_PATH, value: Buffer.from('test') }],
        payload: Buffer.from('Hello World'),
      };
      const rinfo: dgram.RemoteInfo = { address: '192.168.1.100', port: 5683, family: 'IPv4', size: 100 };

      // Spy on the debug log method
      const debugSpy = spyOn(coap.log, 'debug');

      coap.onCoapMessage(message, rinfo);

      // Verify that the debug log was called with correct message
      expect(debugSpy).toHaveBeenCalledWith(expect.stringMatching(/Coap message received from.*IPv4.*192\.168\.1\.100.*:.*5683/));
    });

    it('should handle CoAP message with IPv6 address', () => {
      const message: CoapMessage = {
        version: 1,
        type: 1,
        tokenLength: 0,
        code: 2,
        messageId: 5678,
        token: Buffer.alloc(0),
        options: [],
      };
      const rinfo: dgram.RemoteInfo = { address: '::1', port: 5683, family: 'IPv6', size: 50 };

      // Spy on the debug log method
      const debugSpy = spyOn(coap.log, 'debug');

      coap.onCoapMessage(message, rinfo);

      // Verify that the debug log was called with IPv6 address
      expect(debugSpy).toHaveBeenCalledWith(expect.stringMatching(/Coap message received from.*IPv6.*::1.*:.*5683/));
    });

    it('should be extensible for subclasses (like CoIoT)', () => {
      // This test verifies that onCoapMessage can be overridden in subclasses
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 0,
        code: 1,
        messageId: 1234,
        token: Buffer.alloc(0),
        options: [{ number: COIOT_OPTION_DEVID, value: Buffer.from('SHSW-25#112233445566#1') }],
      };
      const rinfo: dgram.RemoteInfo = { address: '192.168.1.100', port: 5683, family: 'IPv4', size: 50 };

      // Create a spy to track method calls
      const onCoapMessageSpy = spyOn(coap, 'onCoapMessage');

      coap.onCoapMessage(message, rinfo);

      // Verify the method was called with correct parameters
      expect(onCoapMessageSpy).toHaveBeenCalledWith(message, rinfo);
      expect(onCoapMessageSpy).toHaveBeenCalledTimes(1);

      // Verify the message object properties are accessible
      expect(message.options[0].number).toBe(COIOT_OPTION_DEVID);
      expect(message.options[0].value.toString()).toBe('SHSW-25#112233445566#1');
    });
  });

  describe('logCoapMessage', () => {
    beforeEach(() => {
      spyOn(console, 'log').mockImplementation(() => {});
    });

    it('should log CoAP message with URI_PATH option', () => {
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 0,
        code: 1,
        messageId: 1234,
        token: Buffer.alloc(0),
        options: [{ number: COAP_OPTION_URI_PATH, value: Buffer.from('test/path') }],
      };

      coap.logCoapMessage(message);

      // Test passes if no exception is thrown
      expect(true).toBe(true);
    });

    it('should log CoAP message with URI_QUERY option', () => {
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 0,
        code: 1,
        messageId: 1234,
        token: Buffer.alloc(0),
        options: [{ number: COAP_OPTION_URI_QUERY, value: Buffer.from('rt=temperature') }],
      };

      coap.logCoapMessage(message);

      expect(coap.log.log).toHaveBeenCalledWith(expect.anything(), expect.stringMatching(/COAP_OPTION_URI_QUERY => .*rt=temperature/));
    });

    it('should log CoAP message with COIOT_OPTION_DEVID', () => {
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 0,
        code: 1,
        messageId: 1234,
        token: Buffer.alloc(0),
        options: [{ number: COIOT_OPTION_DEVID, value: Buffer.from('SHSW-25#112233445566#1') }],
      };

      coap.logCoapMessage(message);

      // Test passes if no exception is thrown
      expect(true).toBe(true);
    });

    it('should log CoAP message with COIOT_OPTION_SERIAL', () => {
      const serialBuffer = Buffer.alloc(2);
      serialBuffer.writeUInt16LE(12345, 0);

      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 0,
        code: 1,
        messageId: 1234,
        token: Buffer.alloc(0),
        options: [{ number: COIOT_OPTION_SERIAL, value: serialBuffer }],
      };

      coap.logCoapMessage(message);

      expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, expect.stringContaining(`=> 0x3930 => serial: ${GREEN}12345`));
    });

    it('should log CoAP message with COIOT_OPTION_VALIDITY', () => {
      const validityBuffer = Buffer.alloc(2);
      validityBuffer.writeUInt16LE(100, 0); // Even number

      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 0,
        code: 1,
        messageId: 1234,
        token: Buffer.alloc(0),
        options: [{ number: COIOT_OPTION_VALIDITY, value: validityBuffer }],
      };

      coap.logCoapMessage(message);

      expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, expect.stringContaining(`=> 0x6400 => valid for: ${GREEN}10${nf} seconds`));
    });

    it('should log CoAP message with COIOT_OPTION_VALIDITY (odd number)', () => {
      const validityBuffer = Buffer.alloc(2);
      validityBuffer.writeUInt16LE(101, 0); // Odd number

      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 0,
        code: 1,
        messageId: 1234,
        token: Buffer.alloc(0),
        options: [{ number: COIOT_OPTION_VALIDITY, value: validityBuffer }],
      };

      coap.logCoapMessage(message);

      expect(loggerLogSpy).toHaveBeenCalledWith(LogLevel.INFO, expect.stringContaining(`=> 0x6500 => valid for: ${GREEN}404${nf} seconds`));
    });

    it('should log CoAP message with unknown option', () => {
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 0,
        code: 1,
        messageId: 1234,
        token: Buffer.alloc(0),
        options: [{ number: 9999, value: Buffer.from([0x01, 0x02, 0x03, 0x04]) }],
      };

      coap.logCoapMessage(message);

      // Test passes if no exception is thrown
      expect(true).toBe(true);
    });

    it('should log CoAP message with JSON payload', () => {
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 0,
        code: 1,
        messageId: 1234,
        token: Buffer.alloc(0),
        options: [],
        payload: Buffer.from(JSON.stringify({ test: 'data' })),
      };

      coap.logCoapMessage(message);

      // Test passes if no exception is thrown
      expect(true).toBe(true);
    });

    it('should log CoAP message with a non-empty token in the summary line', () => {
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 2,
        code: 1,
        messageId: 1234,
        token: Buffer.from([0xab, 0xcd]),
        options: [],
      };

      coap.logCoapMessage(message);

      expect(true).toBe(true);
    });

    it('should log CoAP message with a non-empty token and JSON payload', () => {
      const message: CoapMessage = {
        version: 1,
        type: 0,
        tokenLength: 4,
        code: 1,
        messageId: 1234,
        token: Buffer.from([0x01, 0x02, 0x03, 0x04]),
        options: [],
        payload: Buffer.from(JSON.stringify({ hello: 'world' })),
      };

      coap.logCoapMessage(message);

      expect(true).toBe(true);
    });
  });

  describe('round-trip encoding/decoding', () => {
    it('should encode and decode the same message', () => {
      const originalMessage: CoapMessage = {
        version: 1,
        type: 1,
        tokenLength: 4,
        code: 2,
        messageId: 5678,
        token: Buffer.from([0xaa, 0xbb, 0xcc, 0xdd]),
        options: [
          { number: 11, value: Buffer.from('hello') },
          { number: 15, value: Buffer.from('world') },
        ],
        payload: Buffer.from('test payload'),
      };

      const encoded = coap.encodeCoapMessage(originalMessage);
      const decoded = coap.decodeCoapMessage(encoded);

      expect(decoded.version).toBe(originalMessage.version);
      expect(decoded.type).toBe(originalMessage.type);
      expect(decoded.tokenLength).toBe(originalMessage.tokenLength);
      expect(decoded.code).toBe(originalMessage.code);
      expect(decoded.messageId).toBe(originalMessage.messageId);
      expect(decoded.token).toEqual(originalMessage.token);
      expect(decoded.options).toHaveLength(originalMessage.options.length);
      expect(decoded.options[0].number).toBe(11);
      expect(decoded.options[0].value).toEqual(Buffer.from('hello'));
      expect(decoded.options[1].number).toBe(15);
      expect(decoded.options[1].value).toEqual(Buffer.from('world'));
      expect(decoded.payload).toEqual(originalMessage.payload);
    });
  });
});
