/**
 * @file packages/dgram/vitest/mdns.test.ts
 * @description Mdns class test
 * @author Luca Liguori
 */

import dgram from 'node:dgram';
import { EventEmitter } from 'node:events';

import { loggerDebugSpy, loggerErrorSpy, loggerInfoSpy, resetTest, setupTest } from '@matterbridge/test-utils/vitest/setup';
import { BLUE, LogLevel, nf } from 'node-ansi-logger';

import {
  DnsClass,
  DnsClassFlag,
  DnsRecordType,
  isFirstOnPort,
  isMdns,
  isMdnsQuery,
  isMdnsResponse,
  Mdns,
  MDNS_MAX_MESSAGE_LENGTH,
  type MdnsMessage,
  type MdnsRecord,
} from '../src/mdns.js';

// Mock node:dgram so the Mdns constructor does not open a real socket. Unlike Jest's automock,
// Vitest's bare automock returns undefined from createSocket, so provide a minimal fake socket
// (only `.on` is exercised during construction; each test replaces mdns.socket with its own mock).
vi.mock('node:dgram', () => {
  const createSocket = vi.fn<() => object>(() => ({
    on: vi.fn<() => void>(),
    bind: vi.fn<() => void>(),
    close: vi.fn<() => void>(),
    send: vi.fn<() => void>(),
    address: vi.fn<() => ReturnType<dgram.Socket['address']>>(() => ({ address: '127.0.0.1', family: 'IPv4', port: 5353 })),
  }));
  return { default: { createSocket }, createSocket };
});

const mockRinfo: dgram.RemoteInfo = { family: 'IPv4', address: '1.2.3.4', port: 5353, size: 32 };

// Mocks AnsiLogger.prototype.log and the console methods, and sets the Vitest process arguments.
await setupTest('MdnsTest');

describe('Mdns', () => {
  let mdns: Mdns;
  let mockSocket: any;
  process.argv.push('--verbose');

  beforeEach(() => {
    mockSocket = {
      send: vi.fn<(...args: any[]) => void>((...args) => {
        const cb = args[args.length - 1];
        if (typeof cb === 'function') cb(null);
      }),
    };
    mdns = new Mdns('test', '224.0.0.251', 5353, 'udp4');
    // Override protected for test
    (mdns as any).socket = mockSocket;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  afterAll(() => {
    vi.restoreAllMocks();
    resetTest();
  });

  it('should construct and initialize properties', () => {
    expect(mdns.deviceQueries).toBeInstanceOf(Map);
    expect(mdns.deviceResponses).toBeInstanceOf(Map);
  });

  describe('isFirstOnPort', () => {
    it.each(['udp4', 'udp6'] as const)('should release the probe socket and return true when %s binds successfully', async (socketType) => {
      const probe = Object.assign(new EventEmitter(), {
        bind: vi.fn((_port: number, _address: string, onBound: () => void) => onBound()),
        address: vi.fn(() => ({ address: '0.0.0.0', family: 'IPv4', port: 5353 })),
        close: vi.fn((onClosed?: () => void) => onClosed?.()),
      });
      const createSocket = vi.spyOn(dgram, 'createSocket').mockReturnValueOnce(probe as unknown as dgram.Socket);
      expect(await isFirstOnPort(socketType)).toBe(true);
      expect(createSocket).toHaveBeenCalledWith({ type: socketType, reuseAddr: false });
      expect(probe.bind).toHaveBeenCalledWith(5353, socketType === 'udp4' ? '0.0.0.0' : '::', expect.any(Function));
      expect(probe.close).toHaveBeenCalledTimes(1);
    });

    it.each(['udp4', 'udp6'] as const)('should release the probe socket and return false when the %s port is occupied', async (socketType) => {
      const probe = Object.assign(new EventEmitter(), {
        bind: vi.fn((_port: number, _address: string, _onBound: () => void) => {
          probe.emit('error', Object.assign(new Error('Address already in use'), { code: 'EADDRINUSE' }));
        }),
        close: vi.fn(),
      });
      const createSocket = vi.spyOn(dgram, 'createSocket').mockReturnValueOnce(probe as unknown as dgram.Socket);
      expect(await isFirstOnPort(socketType, 15353)).toBe(false);
      expect(createSocket).toHaveBeenCalledWith({ type: socketType, reuseAddr: false });
      expect(probe.bind).toHaveBeenCalledWith(15353, socketType === 'udp4' ? '0.0.0.0' : '::', expect.any(Function));
      expect(probe.close).toHaveBeenCalledTimes(1);
    });
  });

  describe('mDNS helper guards', () => {
    it('isMdns should return false for undefined or too-short buffers', () => {
      expect(isMdns(undefined as any)).toBe(false);
      expect(isMdns(Buffer.alloc(0))).toBe(false);
      expect(isMdns(Buffer.alloc(11))).toBe(false);
    });

    it('isMdns should return true only when id == 0', () => {
      const msg = Buffer.alloc(12);
      msg.writeUInt16BE(0, 0);
      expect(isMdns(msg)).toBe(true);

      msg.writeUInt16BE(1, 0);
      expect(isMdns(msg)).toBe(false);
    });

    it('isMdnsQuery / isMdnsResponse should validate length, id and QR bit', () => {
      expect(isMdnsQuery(Buffer.alloc(0))).toBe(false);
      expect(isMdnsResponse(Buffer.alloc(0))).toBe(false);

      const msg = Buffer.alloc(12);
      msg.writeUInt16BE(0, 0); // id

      // Query (QR=0)
      msg.writeUInt16BE(0x0000, 2);
      expect(isMdnsQuery(msg)).toBe(true);
      expect(isMdnsResponse(msg)).toBe(false);

      // Response (QR=1)
      msg.writeUInt16BE(0x8000, 2);
      expect(isMdnsQuery(msg)).toBe(false);
      expect(isMdnsResponse(msg)).toBe(true);

      // Non-mDNS id
      msg.writeUInt16BE(2, 0);
      msg.writeUInt16BE(0x0000, 2);
      expect(isMdnsQuery(msg)).toBe(false);
      msg.writeUInt16BE(0x8000, 2);
      expect(isMdnsResponse(msg)).toBe(false);
    });
  });

  it('should encode and decode DNS names', () => {
    const name = 'example.local';
    const encoded = mdns.encodeDnsName(name);
    const { name: decoded, newOffset } = mdns.decodeDnsName(encoded, 0);
    expect(decoded).toBe(name);
    expect(encoded[encoded.length - 1]).toBe(0);
    expect(newOffset).toBe(encoded.length);
  });

  it('should write the UTF-8 byte length of each label when the name contains non-ASCII characters', () => {
    const encoded = mdns.encodeDnsName('Küche.local');
    // 'Küche' is 5 characters but 6 UTF-8 bytes ('ü' = c3 bc), so its length byte must be 06
    expect(encoded).toEqual(Buffer.from('064bc3bc636865056c6f63616c00', 'hex'));
    const { name: decoded, newOffset } = mdns.decodeDnsName(encoded, 0);
    expect(decoded).toBe('Küche.local');
    expect(newOffset).toBe(encoded.length);
  });

  it('should round-trip escaped DNS label boundaries and reject invalid lengths', () => {
    const name = 'Office\\.Printer\\\\One._http._tcp.local';
    const encoded = mdns.encodeDnsName(name);
    expect(encoded[0]).toBe(Buffer.byteLength('Office.Printer\\One'));
    expect(mdns.decodeDnsName(encoded, 0).name).toBe(name);
    expect(() => mdns.encodeDnsName('x'.repeat(64) + '.local')).toThrow('label length');
    expect(() => mdns.encodeDnsName('a..local')).toThrow('label length');
    expect(() => mdns.encodeDnsName('trailing\\')).toThrow('escape');
    expect(() => mdns.encodeDnsName(Array(5).fill('x'.repeat(63)).join('.'))).toThrow('255');
  });

  describe('encodeTxtRdata', () => {
    it('should encode an empty TXT array as an empty buffer', () => {
      const rdata = mdns.encodeTxtRdata([]);
      expect(Buffer.isBuffer(rdata)).toBe(true);
      expect(rdata.length).toBe(0);
    });

    it('should encode a single ASCII entry', () => {
      const entry = 'test';
      const rdata = mdns.encodeTxtRdata([entry]);
      expect(rdata[0]).toBe(Buffer.from(entry, 'utf8').length);
      expect(rdata.subarray(1).toString('utf8')).toBe(entry);
    });

    it('should encode multiple entries in sequence', () => {
      const entries = ['txtvers=1', 'path=/'];
      const expected = Buffer.concat(
        entries.map((e) => {
          const bytes = Buffer.from(e, 'utf8');
          return Buffer.concat([Buffer.from([bytes.length]), bytes]);
        }),
      );

      const rdata = mdns.encodeTxtRdata(entries);
      expect(rdata.equals(expected)).toBe(true);
    });

    it('should use UTF-8 byte length (not string length) for the prefix', () => {
      const entry = 'café';
      const bytes = Buffer.from(entry, 'utf8');
      const rdata = mdns.encodeTxtRdata([entry]);

      expect(rdata[0]).toBe(bytes.length);
      expect(rdata.subarray(1).equals(bytes)).toBe(true);
    });

    it('should allow an empty string entry', () => {
      const rdata = mdns.encodeTxtRdata(['']);
      expect(rdata.length).toBe(1);
      expect(rdata[0]).toBe(0);
    });

    it('should allow an entry with exactly 255 bytes', () => {
      const entry = 'a'.repeat(255);
      const rdata = mdns.encodeTxtRdata([entry]);

      expect(rdata[0]).toBe(255);
      expect(rdata.subarray(1).toString('utf8')).toBe(entry);
    });

    it('should throw if any entry exceeds 255 bytes', () => {
      const entry = 'a'.repeat(256);
      expect(() => mdns.encodeTxtRdata([entry])).toThrow(/TXT entry too long/);
    });
  });

  describe('encodeSrvRdata', () => {
    it('should encode SRV RDATA with priority, weight, port and target', () => {
      const priority = 1;
      const weight = 2;
      const port = 80;
      const target = 'target.local';

      const rdata = mdns.encodeSrvRdata(priority, weight, port, target);

      expect(rdata.readUInt16BE(0)).toBe(priority);
      expect(rdata.readUInt16BE(2)).toBe(weight);
      expect(rdata.readUInt16BE(4)).toBe(port);

      const decodedTarget = mdns.decodeDnsName(rdata, 6);
      expect(decodedTarget.name).toBe(target);
      expect(decodedTarget.newOffset).toBe(rdata.length);

      const expectedTarget = mdns.encodeDnsName(target);
      expect(rdata.subarray(6).equals(expectedTarget)).toBe(true);
    });
  });

  describe('encodeA', () => {
    it('should encode a valid IPv4 address into 4 bytes', () => {
      const rdata = mdns.encodeA('192.168.1.2');
      expect(rdata.equals(Buffer.from([192, 168, 1, 2]))).toBe(true);
    });

    it('should throw for invalid IPv4 addresses', () => {
      expect(() => mdns.encodeA('')).toThrow(/Invalid IPv4 address/);
      expect(() => mdns.encodeA('1.2.3')).toThrow(/Invalid IPv4 address/);
      expect(() => mdns.encodeA('1.2.3.4.5')).toThrow(/Invalid IPv4 address/);
      expect(() => mdns.encodeA('256.0.0.1')).toThrow(/Invalid IPv4 address/);
      expect(() => mdns.encodeA('1.2.3.-1')).toThrow(/Invalid IPv4 address/);
      expect(() => mdns.encodeA('a.b.c.d')).toThrow(/Invalid IPv4 address/);
    });
  });

  describe('encodeAAAA', () => {
    it('should encode a full 8-group IPv6 address into 16 bytes', () => {
      const rdata = mdns.encodeAAAA('2001:0db8:0000:0000:0000:0000:0000:0001');
      expect(rdata.length).toBe(16);
      expect(rdata.readUInt16BE(0)).toBe(0x2001);
      expect(rdata.readUInt16BE(2)).toBe(0x0db8);
      expect(rdata.readUInt16BE(14)).toBe(0x0001);
    });

    it('should support :: compression and ignore %scope', () => {
      const withScope = mdns.encodeAAAA('fe80::1%12');
      const withoutScope = mdns.encodeAAAA('fe80::1');
      expect(withScope.equals(withoutScope)).toBe(true);

      // fe80::1 => fe80 0000 0000 0000 0000 0000 0000 0001
      expect(withoutScope.readUInt16BE(0)).toBe(0xfe80);
      expect(withoutScope.readUInt16BE(14)).toBe(0x0001);
    });

    it('should throw for invalid IPv6 addresses', () => {
      expect(() => mdns.encodeAAAA('abcd')).toThrow(/Invalid IPv6 address/);
      expect(() => mdns.encodeAAAA('1:2:3:4:5:6:7')).toThrow(/Invalid IPv6 address/);
      expect(() => mdns.encodeAAAA('gggg::1')).toThrow(/Invalid IPv6 group/);
    });

    it('should support an address with empty left part (::1)', () => {
      const rdata = mdns.encodeAAAA('::1');
      expect(rdata.length).toBe(16);
      expect(rdata.readUInt16BE(14)).toBe(0x0001);
    });

    it('should throw for out-of-range IPv6 group in full 8-group form', () => {
      expect(() => mdns.encodeAAAA('10000:0:0:0:0:0:0:1')).toThrow('Invalid IPv6 group: 10000');
    });

    it('should throw for out-of-range IPv6 group in :: form', () => {
      expect(() => mdns.encodeAAAA('10000::1')).toThrow('Invalid IPv6 group: 10000');
    });

    it('should throw when :: expansion would exceed 8 groups (missing < 0)', () => {
      expect(() => mdns.encodeAAAA('1:2:3:4:5:6:7:8:9::1')).toThrow(/Invalid IPv6 address/);
    });

    it('should throw for an empty group when no :: is present', () => {
      expect(() => mdns.encodeAAAA(':1:2:3:4:5:6:7')).toThrow(/Invalid IPv6 group/);
    });
  });

  it('should decode a valid mDNS message', () => {
    // Minimal valid DNS query: header + 1 question for _http._tcp.local PTR
    const name = '_http._tcp.local';
    const qname = mdns.encodeDnsName(name);
    const header = Buffer.alloc(12);
    header.writeUInt16BE(0, 0); // id
    header.writeUInt16BE(0, 2); // flags
    header.writeUInt16BE(1, 4); // qdcount
    const qtype = Buffer.alloc(2);
    qtype.writeUInt16BE(DnsRecordType.PTR, 0);
    const qclass = Buffer.alloc(2);
    qclass.writeUInt16BE(DnsClass.IN, 0);
    const buf = Buffer.concat([header, qname, qtype, qclass]);
    const msg = mdns.decodeMdnsMessage(buf);
    expect(msg.questions?.[0].name).toBe(name);
    expect(msg.questions?.[0].type).toBe(DnsRecordType.PTR);
    expect(msg.questions?.[0].class).toBe(DnsClass.IN);
  });

  it('should throw on too short mDNS message', () => {
    expect(() => mdns.decodeMdnsMessage(Buffer.alloc(5))).toThrow('mDNS message too short');
  });

  it('should decode PTR, TXT, SRV, A, AAAA, NSEC, and fallback records', () => {
    // PTR
    const ptrName = mdns.encodeDnsName('service.local');
    const rr = Buffer.concat([mdns.encodeDnsName('foo.local'), Buffer.from([0, DnsRecordType.PTR, 0, DnsClass.IN, 0, 0, 0, 1, 0, ptrName.length]), ptrName]);
    let { record } = mdns.decodeResourceRecord(rr, 0);
    expect(record.type).toBe(DnsRecordType.PTR);
    expect(record.data).toBe('service.local');
    expect(record.text).toBe('service.local');
    // TXT
    const txt = Buffer.concat([
      mdns.encodeDnsName('foo.local'),
      Buffer.from([0, DnsRecordType.TXT, 0, DnsClass.IN, 0, 0, 0, 1, 0, 11]),
      Buffer.from([4]),
      Buffer.from('test'),
      Buffer.from([5]),
      Buffer.from('a=1,2'),
    ]);
    record = mdns.decodeResourceRecord(txt, 0).record;
    expect(record.type).toBe(DnsRecordType.TXT);
    expect(record.data).toEqual(['test', 'a=1,2']);
    expect(record.text).toBe('test, a=1,2');
    // SRV
    const srvTarget = mdns.encodeDnsName('target.local');
    const srv = Buffer.concat([
      mdns.encodeDnsName('foo.local'),
      Buffer.from([0, DnsRecordType.SRV, 0, DnsClass.IN, 0, 0, 0, 1, 0, srvTarget.length + 6]),
      Buffer.from([0, 1, 0, 2, 0, 80]),
      srvTarget,
    ]);
    record = mdns.decodeResourceRecord(srv, 0).record;
    expect(record.type).toBe(DnsRecordType.SRV);
    expect(record.data).toEqual({ priority: 1, weight: 2, port: 80, target: 'target.local' });
    expect(record.text).toBe('target.local:80 (priority 1, weight 2)');
    // A
    const a = Buffer.concat([mdns.encodeDnsName('foo.local'), Buffer.from([0, DnsRecordType.A, 0, DnsClass.IN, 0, 0, 0, 1, 0, 4]), Buffer.from([192, 168, 1, 2])]);
    record = mdns.decodeResourceRecord(a, 0).record;
    expect(record.type).toBe(DnsRecordType.A);
    expect(record.data).toBe('192.168.1.2');
    expect(record.text).toBe('192.168.1.2');
    // AAAA
    const aaaa = Buffer.concat([mdns.encodeDnsName('foo.local'), Buffer.from([0, DnsRecordType.AAAA, 0, DnsClass.IN, 0, 0, 0, 1, 0, 16]), Buffer.alloc(16, 1)]);
    record = mdns.decodeResourceRecord(aaaa, 0).record;
    expect(record.type).toBe(DnsRecordType.AAAA);
    expect(record.data).toContain(':');
    expect(record.text).toBe(record.data as string);
    // NSEC (minimal, with empty bitmap)
    const nsecDomain = mdns.encodeDnsName('next.local');
    const nsec = Buffer.concat([
      mdns.encodeDnsName('foo.local'),
      Buffer.from([0, DnsRecordType.NSEC, 0, DnsClass.IN, 0, 0, 0, 1, 0, nsecDomain.length + 2]),
      nsecDomain,
      Buffer.from([0, 0]),
    ]);
    record = mdns.decodeResourceRecord(nsec, 0).record;
    expect(record.type).toBe(DnsRecordType.NSEC);
    expect(record.data).toEqual({ nextDomain: 'next.local', types: [] });
    expect(record.text).toBe('next.local []');
    // Fallback (unknown type)
    const fallback = Buffer.concat([mdns.encodeDnsName('foo.local'), Buffer.from([0, 99, 0, DnsClass.IN, 0, 0, 0, 1, 0, 2]), Buffer.from([0xab, 0xcd])]);
    record = mdns.decodeResourceRecord(fallback, 0).record;
    expect(record.type as number).toBe(99);
    expect(record.data).toBe('abcd');
    expect(record.text).toBe('abcd');
  });

  it('should throw when resource record bounds or lengths are invalid', () => {
    const owner = mdns.encodeDnsName('foo.local');
    // Truncated question header after QNAME
    const shortQuestionHeader = Buffer.alloc(12);
    shortQuestionHeader.writeUInt16BE(1, 4); // QDCOUNT = 1
    const shortQuestion = Buffer.concat([shortQuestionHeader, owner, Buffer.from([0, DnsRecordType.PTR])]);
    expect(() => mdns.decodeMdnsMessage(shortQuestion)).toThrow('mDNS question header exceeds message bounds');
    // Truncated record header (< 10 bytes after NAME)
    const shortRecordHeader = Buffer.concat([owner, Buffer.from([0, DnsRecordType.A, 0, DnsClass.IN])]);
    expect(() => mdns.decodeResourceRecord(shortRecordHeader, 0)).toThrow('mDNS record header exceeds message bounds');
    // RDLENGTH exceeds packet buffer
    const overBuffer = Buffer.concat([owner, Buffer.from([0, DnsRecordType.A, 0, DnsClass.IN, 0, 0, 0, 1, 0, 10]), Buffer.from([192, 168, 1, 2])]);
    expect(() => mdns.decodeResourceRecord(overBuffer, 0)).toThrow('mDNS record data exceeds message bounds');
    // PTR RDLENGTH does not match encoded domain name length
    const ptrTarget = mdns.encodeDnsName('service.local');
    const badPtr = Buffer.concat([owner, Buffer.from([0, DnsRecordType.PTR, 0, DnsClass.IN, 0, 0, 0, 1, 0, ptrTarget.length + 1]), ptrTarget, Buffer.from([0])]);
    expect(() => mdns.decodeResourceRecord(badPtr, 0)).toThrow('Invalid PTR record length');
    // TXT string exceeds RDLENGTH
    const badTxt = Buffer.concat([owner, Buffer.from([0, DnsRecordType.TXT, 0, DnsClass.IN, 0, 0, 0, 1, 0, 3]), Buffer.from([5]), Buffer.from('ab')]);
    expect(() => mdns.decodeResourceRecord(badTxt, 0)).toThrow('TXT string exceeds record bounds');
    // SRV RDLENGTH < 6
    const shortSrv = Buffer.concat([owner, Buffer.from([0, DnsRecordType.SRV, 0, DnsClass.IN, 0, 0, 0, 1, 0, 4]), Buffer.from([0, 0, 0, 0])]);
    expect(() => mdns.decodeResourceRecord(shortSrv, 0)).toThrow('Invalid SRV record length');
    // SRV trailing byte after target name
    const srvTarget = mdns.encodeDnsName('target.local');
    const badLenSrv = Buffer.concat([
      owner,
      Buffer.from([0, DnsRecordType.SRV, 0, DnsClass.IN, 0, 0, 0, 1, 0, srvTarget.length + 7]),
      Buffer.from([0, 0, 0, 0, 0, 80]),
      srvTarget,
      Buffer.from([0]),
    ]);
    expect(() => mdns.decodeResourceRecord(badLenSrv, 0)).toThrow('Invalid SRV record length');
    // A RDLENGTH !== 4
    const badA = Buffer.concat([owner, Buffer.from([0, DnsRecordType.A, 0, DnsClass.IN, 0, 0, 0, 1, 0, 3]), Buffer.from([192, 168, 1])]);
    expect(() => mdns.decodeResourceRecord(badA, 0)).toThrow('Invalid A record length');
    // AAAA RDLENGTH !== 16
    const badAaaa = Buffer.concat([owner, Buffer.from([0, DnsRecordType.AAAA, 0, DnsClass.IN, 0, 0, 0, 1, 0, 4]), Buffer.alloc(4)]);
    expect(() => mdns.decodeResourceRecord(badAaaa, 0)).toThrow('Invalid AAAA record length');
    // NSEC RDLENGTH shorter than nextDomain
    const nsecDomain = mdns.encodeDnsName('next.local');
    const badNsec = Buffer.concat([owner, Buffer.from([0, DnsRecordType.NSEC, 0, DnsClass.IN, 0, 0, 0, 1, 0, 2]), nsecDomain]);
    expect(() => mdns.decodeResourceRecord(badNsec, 0)).toThrow('Invalid NSEC record length');
    // NSEC truncated bitmap window header (1 byte remaining)
    const badNsecWindowHeader = Buffer.concat([owner, Buffer.from([0, DnsRecordType.NSEC, 0, DnsClass.IN, 0, 0, 0, 1, 0, nsecDomain.length + 1]), nsecDomain, Buffer.from([0])]);
    expect(() => mdns.decodeResourceRecord(badNsecWindowHeader, 0)).toThrow('Invalid NSEC record length');
    // NSEC windowLength > 32
    const badNsecWindowSize = Buffer.concat([
      owner,
      Buffer.from([0, DnsRecordType.NSEC, 0, DnsClass.IN, 0, 0, 0, 1, 0, nsecDomain.length + 35]),
      nsecDomain,
      Buffer.from([0, 33]),
      Buffer.alloc(33),
    ]);
    expect(() => mdns.decodeResourceRecord(badNsecWindowSize, 0)).toThrow('Invalid NSEC record length');
    // NSEC bitmap window payload exceeds RDLENGTH
    const badNsecWindowBounds = Buffer.concat([
      owner,
      Buffer.from([0, DnsRecordType.NSEC, 0, DnsClass.IN, 0, 0, 0, 1, 0, nsecDomain.length + 3]),
      nsecDomain,
      Buffer.from([0, 4, 0x80]),
    ]);
    expect(() => mdns.decodeResourceRecord(badNsecWindowBounds, 0)).toThrow('Invalid NSEC record length');
  });

  it('should send a query and log', () => {
    mdns.log.logLevel = LogLevel.DEBUG;
    mdns.sendQuery([{ name: 'foo.local', type: DnsRecordType.PTR, class: DnsClass.IN }]);
    expect(mockSocket.send).toHaveBeenCalled();
    expect(loggerDebugSpy).toHaveBeenCalledWith(`Dgram mDNS server sent query message: ${BLUE}foo.local${nf} ${BLUE}PTR${nf} (${BLUE}multicast response${nf})`);
  });

  it('should log when a query requests a unicast response', () => {
    mdns.log.logLevel = LogLevel.DEBUG;
    mdns.sendQuery([{ name: 'foo.local', type: DnsRecordType.PTR, class: DnsClass.IN, unicastResponse: true }]);
    expect(loggerDebugSpy).toHaveBeenCalledWith(`Dgram mDNS server sent query message: ${BLUE}foo.local${nf} ${BLUE}PTR${nf} (${BLUE}unicast response${nf})`);
  });

  it('should log the numeric type of a query for an unknown record type', () => {
    mdns.log.logLevel = LogLevel.DEBUG;
    mdns.sendQuery([{ name: 'foo.local', type: 65280, class: DnsClass.IN }]);
    expect(loggerDebugSpy).toHaveBeenCalledWith(`Dgram mDNS server sent query message: ${BLUE}foo.local${nf} ${BLUE}65280${nf} (${BLUE}multicast response${nf})`);
  });

  it('should not build the sent query log below the debug level', () => {
    mdns.log.logLevel = LogLevel.INFO;
    mdns.sendQuery([{ name: 'foo.local', type: DnsRecordType.PTR, class: DnsClass.IN }]);
    expect(mockSocket.send).toHaveBeenCalled();
    expect(loggerDebugSpy).not.toHaveBeenCalledWith(expect.stringContaining('sent query message'));
  });

  it('should send a query with known answers, authorities and additionals when they are provided', () => {
    const ptrRdata = mdns.encodeDnsName('instance._http._tcp.local');
    const srvRdata = mdns.encodeSrvRdata(0, 0, 8080, 'host.local');
    const aRdata = mdns.encodeA('192.168.1.10');

    const query = mdns.sendQuery(
      [{ name: '_http._tcp.local', type: DnsRecordType.PTR, class: DnsClass.IN }],
      [{ name: '_http._tcp.local', rtype: DnsRecordType.PTR, rclass: DnsClass.IN, ttl: 100, rdata: ptrRdata }],
      [{ name: 'instance._http._tcp.local', rtype: DnsRecordType.SRV, rclass: DnsClass.IN, flush: true, ttl: 120, rdata: srvRdata }],
      [{ name: 'host.local', rtype: DnsRecordType.A, rclass: DnsClass.IN, ttl: 120, rdata: aRdata }],
    );

    expect(mockSocket.send.mock.calls[0][0]).toBe(query);
    expect(query.readUInt16BE(2)).toBe(0); // Flags: QR=0 (query)
    expect(query.readUInt16BE(4)).toBe(1); // QDCOUNT
    expect(query.readUInt16BE(6)).toBe(1); // ANCOUNT
    expect(query.readUInt16BE(8)).toBe(1); // NSCOUNT
    expect(query.readUInt16BE(10)).toBe(1); // ARCOUNT
    const decoded = mdns.decodeMdnsMessage(query);
    expect(decoded.questions).toEqual([{ name: '_http._tcp.local', type: DnsRecordType.PTR, class: DnsClass.IN, unicastResponse: false }]);
    expect(decoded.answers).toEqual([
      {
        name: '_http._tcp.local',
        type: DnsRecordType.PTR,
        class: DnsClass.IN,
        cacheFlush: false,
        ttl: 100,
        data: 'instance._http._tcp.local',
        text: 'instance._http._tcp.local',
      },
    ]);
    expect(decoded.authorities).toMatchObject([
      {
        name: 'instance._http._tcp.local',
        type: DnsRecordType.SRV,
        ttl: 120,
        data: { priority: 0, weight: 0, port: 8080, target: 'host.local' },
        text: 'host.local:8080 (priority 0, weight 0)',
      },
    ]);
    expect(mdns.dnsResponseClassToString(decoded.authorities?.[0].class ?? 0, decoded.authorities?.[0].cacheFlush)).toBe('IN|FLUSH');
    expect(decoded.additionals).toEqual([
      { name: 'host.local', type: DnsRecordType.A, class: DnsClass.IN, cacheFlush: false, ttl: 120, data: '192.168.1.10', text: '192.168.1.10' },
    ]);
  });

  describe('encoding of resource records, queries and responses', () => {
    // Hex helpers for the expected wire format.
    const aLocal = '0161056c6f63616c00'; // 'a.local' in DNS label format
    const hex = (...parts: string[]): Buffer<ArrayBuffer> => Buffer.from(parts.join(''), 'hex');

    it('should encode a resource record byte by byte when flush is not set', () => {
      const record = mdns.encodeResourceRecord({ name: 'a.local', rtype: DnsRecordType.A, rclass: DnsClass.IN, ttl: 120, rdata: mdns.encodeA('192.168.1.10') });
      expect(record).toEqual(hex(aLocal, '0001', '0001', '00000078', '0004', 'c0a8010a'));
    });

    it('should encode a resource record with the same bytes when flush is explicitly false', () => {
      const record = mdns.encodeResourceRecord({ name: 'a.local', rtype: DnsRecordType.A, rclass: DnsClass.IN, flush: false, ttl: 120, rdata: mdns.encodeA('192.168.1.10') });
      expect(record).toEqual(hex(aLocal, '0001', '0001', '00000078', '0004', 'c0a8010a'));
    });

    it('should set the cache-flush bit in the class when flush is true', () => {
      const record = mdns.encodeResourceRecord({ name: 'a.local', rtype: DnsRecordType.A, rclass: DnsClass.IN, flush: true, ttl: 120, rdata: mdns.encodeA('192.168.1.10') });
      expect(record).toEqual(hex(aLocal, '0001', '8001', '00000078', '0004', 'c0a8010a'));
    });

    it('should keep the cache-flush bit when rclass already has it and flush is false', () => {
      const record = mdns.encodeResourceRecord({ name: 'a.local', rtype: DnsRecordType.A, rclass: 0x8001, ttl: 120, rdata: mdns.encodeA('192.168.1.10') });
      expect(record).toEqual(hex(aLocal, '0001', '8001', '00000078', '0004', 'c0a8010a'));
    });

    it('should encode a goodbye record with ttl 0 and empty rdata', () => {
      const record = mdns.encodeResourceRecord({ name: 'a.local', rtype: DnsRecordType.TXT, rclass: DnsClass.IN, ttl: 0, rdata: Buffer.alloc(0) });
      expect(record).toEqual(hex(aLocal, '0010', '0001', '00000000', '0000'));
    });

    it('should build the exact query packet with a QU question, a known answer, an authority and an additional', () => {
      const query = mdns.sendQuery(
        [{ name: 'a.local', type: DnsRecordType.ANY, class: DnsClass.IN, unicastResponse: true }],
        [{ name: 'a.local', rtype: DnsRecordType.A, rclass: DnsClass.IN, ttl: 60, rdata: mdns.encodeA('192.168.1.10') }],
        [{ name: 'a.local', rtype: DnsRecordType.A, rclass: DnsClass.IN, flush: true, ttl: 120, rdata: mdns.encodeA('192.168.1.11') }],
        [{ name: 'a.local', rtype: DnsRecordType.TXT, rclass: DnsClass.IN, ttl: 4500, rdata: Buffer.alloc(0) }],
      );
      expect(query).toEqual(
        hex(
          '0000', // ID
          '0000', // Flags: standard query
          '0001', // QDCOUNT
          '0001', // ANCOUNT
          '0001', // NSCOUNT
          '0001', // ARCOUNT
          `${aLocal}00ff8001`, // Question: a.local ANY IN|QU
          'c00c000100010000003c0004c0a8010a', // Known answer: a.local (pointer to the question name at 12) A IN ttl 60 192.168.1.10
          'c00c00018001000000780004c0a8010b', // Authority: a.local (pointer) A IN|FLUSH ttl 120 192.168.1.11
          'c00c00100001000011940000', // Additional: a.local (pointer) TXT IN ttl 4500 empty
        ),
      );
      expect(mockSocket.send).toHaveBeenCalledWith(query, 0, query.length, 5353, '224.0.0.251', expect.any(Function));
      // Verbose logging (--verbose is set for this suite) logs every section
      expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('Question: '));
      expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('Answer: '));
      expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('Authority: '));
      expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('Additional: '));
    });

    it('should build the exact response packet with a flushed answer, an authority and an additional', () => {
      const response = mdns.sendResponse(
        [{ name: 'a.local', rtype: DnsRecordType.A, rclass: DnsClass.IN, flush: true, ttl: 120, rdata: mdns.encodeA('192.168.1.10') }],
        [{ name: 'a.local', rtype: DnsRecordType.A, rclass: DnsClass.IN, ttl: 60, rdata: mdns.encodeA('192.168.1.11') }],
        [{ name: 'a.local', rtype: DnsRecordType.TXT, rclass: DnsClass.IN, ttl: 4500, rdata: Buffer.alloc(0) }],
      );
      expect(response).toEqual(
        hex(
          '0000', // ID
          '8400', // Flags: QR response + AA
          '0000', // QDCOUNT
          '0001', // ANCOUNT
          '0001', // NSCOUNT
          '0001', // ARCOUNT
          `${aLocal}00018001000000780004c0a8010a`, // Answer: a.local A IN|FLUSH ttl 120 192.168.1.10
          'c00c000100010000003c0004c0a8010b', // Authority: a.local (pointer to the answer name at 12) A IN ttl 60 192.168.1.11
          'c00c00100001000011940000', // Additional: a.local (pointer) TXT IN ttl 4500 empty
        ),
      );
      expect(mockSocket.send).toHaveBeenCalledWith(response, 0, response.length, 5353, '224.0.0.251', expect.any(Function));
    });

    const recordA = { name: 'a.local', rtype: DnsRecordType.A, rclass: DnsClass.IN, ttl: 120, rdata: Buffer.from([192, 168, 1, 10]) };
    const recordB = { name: 'b.local', rtype: DnsRecordType.A, rclass: DnsClass.IN, ttl: 120, rdata: Buffer.from([192, 168, 1, 11]) };
    const decodedA: MdnsRecord = { name: 'a.local', type: DnsRecordType.A, class: DnsClass.IN, cacheFlush: false, ttl: 120, data: '192.168.1.10', text: '192.168.1.10' };
    const decodedB: MdnsRecord = { name: 'b.local', type: DnsRecordType.A, class: DnsClass.IN, cacheFlush: false, ttl: 120, data: '192.168.1.11', text: '192.168.1.11' };
    const question = { name: 'a.local', type: DnsRecordType.A, class: DnsClass.IN, unicastResponse: false };

    for (const section of ['answers', 'authorities', 'additionals'] as const) {
      it(`should send a query with only ${section} when the other record sections are empty`, () => {
        const records = [recordA, recordB];
        const query = mdns.sendQuery([question], section === 'answers' ? records : [], section === 'authorities' ? records : [], section === 'additionals' ? records : []);
        expect(query.readUInt16BE(4)).toBe(1); // QDCOUNT
        expect(query.readUInt16BE(6)).toBe(section === 'answers' ? 2 : 0); // ANCOUNT
        expect(query.readUInt16BE(8)).toBe(section === 'authorities' ? 2 : 0); // NSCOUNT
        expect(query.readUInt16BE(10)).toBe(section === 'additionals' ? 2 : 0); // ARCOUNT
        const decoded = mdns.decodeMdnsMessage(query);
        expect(decoded.questions).toEqual([question]);
        expect(decoded.answers).toEqual(section === 'answers' ? [decodedA, decodedB] : []);
        expect(decoded.authorities).toEqual(section === 'authorities' ? [decodedA, decodedB] : []);
        expect(decoded.additionals).toEqual(section === 'additionals' ? [decodedA, decodedB] : []);
      });
    }

    for (const section of ['authorities', 'additionals'] as const) {
      it(`should send a response with only ${section} besides the answers when the other section is empty`, () => {
        const records = [recordA, recordB];
        const response = mdns.sendResponse([recordA], section === 'authorities' ? records : [], section === 'additionals' ? records : []);
        expect(response.readUInt16BE(4)).toBe(0); // QDCOUNT
        expect(response.readUInt16BE(6)).toBe(1); // ANCOUNT
        expect(response.readUInt16BE(8)).toBe(section === 'authorities' ? 2 : 0); // NSCOUNT
        expect(response.readUInt16BE(10)).toBe(section === 'additionals' ? 2 : 0); // ARCOUNT
        const decoded = mdns.decodeMdnsMessage(response);
        expect(decoded.questions).toEqual([]);
        expect(decoded.answers).toEqual([decodedA]);
        expect(decoded.authorities).toEqual(section === 'authorities' ? [decodedA, decodedB] : []);
        expect(decoded.additionals).toEqual(section === 'additionals' ? [decodedA, decodedB] : []);
      });
    }
  });

  describe('name compression', () => {
    const hex = (...parts: string[]): Buffer<ArrayBuffer> => Buffer.from(parts.join(''), 'hex');

    it('should register every suffix and replace the longest known suffix with a pointer', () => {
      const compression = new Map<string, number>();
      expect(mdns.encodeDnsName('a._http._tcp.local', compression, 12)).toEqual(mdns.encodeDnsName('a._http._tcp.local'));
      expect(compression).toEqual(
        new Map([
          ['a._http._tcp.local', 12],
          ['_http._tcp.local', 14],
          ['_tcp.local', 20],
          ['local', 25],
        ]),
      );
      expect(mdns.encodeDnsName('b._http._tcp.local', compression, 40)).toEqual(hex('0162', 'c00e')); // 'b' + pointer to '_http._tcp.local' at 14
      expect(mdns.encodeDnsName('a._http._tcp.local', compression, 44)).toEqual(hex('c00c')); // Whole name already written at 12
      expect(compression.get('b._http._tcp.local')).toBe(40);
    });

    it('should not register suffixes at offsets a pointer cannot reach', () => {
      const compression = new Map<string, number>();
      expect(mdns.encodeDnsName('a.local', compression, 0x3ffe)).toEqual(mdns.encodeDnsName('a.local'));
      expect(compression).toEqual(new Map([['a.local', 0x3ffe]])); // 'local' would be at 0x4000
    });

    it('should encode the empty name without compression', () => {
      const compression = new Map<string, number>();
      expect(mdns.encodeDnsName('')).toEqual(Buffer.from([0]));
      expect(mdns.encodeDnsName('', compression, 12)).toEqual(Buffer.from([0]));
      expect(compression.size).toBe(0);
    });

    it('should accept one trailing root separator and reject empty interior labels', () => {
      const wire = Buffer.from([7, ...Buffer.from('example'), 5, ...Buffer.from('local'), 0]);
      expect(mdns.encodeDnsName('example.local')).toEqual(wire);
      expect(mdns.encodeDnsName('example.local.')).toEqual(wire);
      for (const name of ['.', '.example.local', 'example..local', 'example.local..']) {
        expect(() => mdns.encodeDnsName(name)).toThrow('Invalid DNS label length');
      }
    });

    it('should compress the domain name in the rdata of a PTR record', () => {
      const response = mdns.sendResponse([
        { name: '_http._tcp.local', rtype: DnsRecordType.PTR, rclass: DnsClass.IN, ttl: 120, rdata: mdns.encodeDnsName('inst._http._tcp.local') },
      ]);
      expect(response).toEqual(
        hex(
          '000084000000000100000000', // Header: QR + AA, ANCOUNT 1
          '055f68747470045f746370056c6f63616c00', // Owner name: _http._tcp.local at 12
          '000c000100000078', // PTR IN ttl 120
          '0007', // RDLENGTH: 'inst' + pointer
          '04696e7374c00c', // rdata: 'inst' + pointer to '_http._tcp.local' at 12
        ),
      );
      expect(mdns.decodeMdnsMessage(response).answers?.[0].data).toBe('inst._http._tcp.local');
    });

    it('should compress the target in the rdata of a SRV record', () => {
      const response = mdns.sendResponse([
        { name: 'host.local', rtype: DnsRecordType.A, rclass: DnsClass.IN, ttl: 120, rdata: mdns.encodeA('192.168.1.10') },
        { name: 'inst._http._tcp.local', rtype: DnsRecordType.SRV, rclass: DnsClass.IN, ttl: 120, rdata: mdns.encodeSrvRdata(0, 0, 8080, 'host.local') },
      ]);
      expect(response.subarray(38)).toEqual(
        hex(
          '04696e7374055f68747470045f746370c011', // Owner name: 'inst._http._tcp' + pointer to 'local' at 17
          '0021000100000078', // SRV IN ttl 120
          '0008', // RDLENGTH: priority, weight, port + pointer
          '000000001f90c00c', // rdata: 0, 0, 8080 + pointer to 'host.local' at 12
        ),
      );
      const srvAnswer = mdns.decodeMdnsMessage(response).answers?.[1];
      expect(srvAnswer?.data).toEqual({ priority: 0, weight: 0, port: 8080, target: 'host.local' });
      expect(srvAnswer?.text).toBe('host.local:8080 (priority 0, weight 0)');
    });

    it('should send the rdata unchanged when it is not exactly an uncompressed name', () => {
      const trailing = Buffer.concat([mdns.encodeDnsName('foo.local'), Buffer.from([1])]);
      const invalid = Buffer.from([5, 1]); // Label length beyond the rdata
      for (const rdata of [trailing, invalid, Buffer.alloc(0)]) {
        const compression = new Map<string, number>([['foo.local', 12]]);
        const record = mdns.encodeResourceRecord({ name: 'foo.local', rtype: DnsRecordType.PTR, rclass: DnsClass.IN, ttl: 120, rdata }, compression, 40);
        expect(record).toEqual(Buffer.concat([hex('c00c', '000c000100000078'), Buffer.from([0, rdata.length]), rdata]));
      }
    });

    it('should fit 29 Matter known answers in a 1428-byte query as a compressing sender does', () => {
      const answers = Array.from({ length: 29 }, (_, i) => ({
        name: '_matter._tcp.local',
        rtype: DnsRecordType.PTR,
        rclass: DnsClass.IN,
        ttl: 117,
        rdata: mdns.encodeDnsName(`CAD2FA0F285B2850-${i.toString(16).toUpperCase().padStart(16, '0')}._matter._tcp.local`),
      }));
      const query = mdns.sendQuery([{ name: '_matter._tcp.local', type: DnsRecordType.PTR, class: DnsClass.IN }], answers);
      // Header 12 + question 24 + 29 answers of 48 bytes (pointer owner 2 + fields 10 + rdata 34 + pointer 2)
      expect(query.length).toBe(1428);
      expect(query.length).toBeLessThanOrEqual(MDNS_MAX_MESSAGE_LENGTH);
      expect(mdns.decodeMdnsMessage(query).answers?.map((answer) => answer.data)).toEqual(answers.map((answer) => mdns.decodeDnsName(answer.rdata, 0).name));
    });
  });

  it('should send a response and log', () => {
    const rdata = mdns.encodeDnsName('foo.local');
    mdns.sendResponse([{ name: 'foo.local', rtype: DnsRecordType.PTR, rclass: DnsClass.IN, ttl: 120, rdata }]);
    expect(mockSocket.send).toHaveBeenCalled();
    expect(loggerDebugSpy).toHaveBeenCalled();
  });

  it('should send a multi-answer response with correct ANCOUNT', () => {
    const rdata1 = mdns.encodeDnsName('instance1._http._tcp.local');
    const rdata2 = mdns.encodeDnsName('instance2._http._tcp.local');

    mdns.sendResponse([
      { name: '_http._tcp.local', rtype: DnsRecordType.PTR, rclass: DnsClass.IN, ttl: 120, rdata: rdata1 },
      { name: '_http._tcp.local', rtype: DnsRecordType.PTR, rclass: DnsClass.IN, ttl: 120, rdata: rdata2 },
    ]);

    const sendArgs = mockSocket.send.mock.calls[0];
    const responseBuffer = sendArgs[0] as Buffer;

    expect(responseBuffer.readUInt16BE(6)).toBe(2); // ANCOUNT
    const decoded = mdns.decodeMdnsMessage(responseBuffer);
    expect(decoded.anCount).toBe(2);
    expect(decoded.answers?.length).toBe(2);
    expect(decoded.answers?.[0].name).toBe('_http._tcp.local');
    expect(decoded.answers?.[0].type).toBe(DnsRecordType.PTR);
  });

  it('should send a response with authorities and additionals when they are provided', () => {
    const ptrRdata = mdns.encodeDnsName('instance._http._tcp.local');
    const srvRdata = mdns.encodeSrvRdata(0, 0, 8080, 'host.local');
    const txtRdata = mdns.encodeTxtRdata(['path=/']);
    const aRdata = mdns.encodeA('192.168.1.10');

    mdns.sendResponse(
      [{ name: '_http._tcp.local', rtype: DnsRecordType.PTR, rclass: DnsClass.IN, ttl: 120, rdata: ptrRdata }],
      [{ name: 'instance._http._tcp.local', rtype: DnsRecordType.SRV, rclass: DnsClass.IN, ttl: 120, rdata: srvRdata }],
      [
        { name: 'instance._http._tcp.local', rtype: DnsRecordType.TXT, rclass: DnsClass.IN, flush: true, ttl: 4500, rdata: txtRdata },
        { name: 'host.local', rtype: DnsRecordType.A, rclass: DnsClass.IN, ttl: 120, rdata: aRdata },
      ],
    );

    const responseBuffer = mockSocket.send.mock.calls[0][0] as Buffer;
    expect(responseBuffer.readUInt16BE(6)).toBe(1); // ANCOUNT
    expect(responseBuffer.readUInt16BE(8)).toBe(1); // NSCOUNT
    expect(responseBuffer.readUInt16BE(10)).toBe(2); // ARCOUNT
    const decoded = mdns.decodeMdnsMessage(responseBuffer);
    expect(decoded.answers).toEqual([
      {
        name: '_http._tcp.local',
        type: DnsRecordType.PTR,
        class: DnsClass.IN,
        cacheFlush: false,
        ttl: 120,
        data: 'instance._http._tcp.local',
        text: 'instance._http._tcp.local',
      },
    ]);
    expect(decoded.authorities).toEqual([
      {
        name: 'instance._http._tcp.local',
        type: DnsRecordType.SRV,
        class: DnsClass.IN,
        cacheFlush: false,
        ttl: 120,
        data: { priority: 0, weight: 0, port: 8080, target: 'host.local' },
        text: 'host.local:8080 (priority 0, weight 0)',
      },
    ]);
    expect(decoded.additionals).toMatchObject([
      { name: 'instance._http._tcp.local', type: DnsRecordType.TXT, ttl: 4500, data: ['path=/'], text: 'path=/' },
      { name: 'host.local', type: DnsRecordType.A, class: DnsClass.IN, cacheFlush: false, ttl: 120, data: '192.168.1.10', text: '192.168.1.10' },
    ]);
    expect(mdns.dnsResponseClassToString(decoded.additionals?.[0].class ?? 0, decoded.additionals?.[0].cacheFlush)).toBe('IN|FLUSH');
    expect(mdns.dnsResponseClassToString(decoded.additionals?.[1].class ?? 0, decoded.additionals?.[1].cacheFlush)).toBe('IN');
  });

  it('should throw if sendResponse answers array is empty', () => {
    expect(() => mdns.sendResponse([])).toThrow('sendResponse requires a non-empty answers array');
  });

  it('should convert DNS types and classes to string', () => {
    expect(mdns.dnsTypeToString(DnsRecordType.PTR)).toBe('PTR');
    expect(mdns.dnsTypeToString(9999)).toBe('TYPE9999');
    // oxlint-disable-next-line no-bitwise
    expect(mdns.dnsResponseClassToString(DnsClass.IN | DnsClassFlag.FLUSH)).toContain('IN|FLUSH');
    // oxlint-disable-next-line no-bitwise
    expect(mdns.dnsQuestionClassToString(DnsClass.IN | DnsClassFlag.QU)).toContain('IN|QU');
  });

  it('should log mDNS message and devices', () => {
    const msg = {
      id: 0,
      qr: 0,
      opcode: 0,
      aa: false,
      tc: false,
      rd: false,
      ra: false,
      z: 0,
      rcode: 0,
      qdCount: 1,
      anCount: 0,
      nsCount: 0,
      arCount: 0,
      questions: [{ name: 'foo.local', type: DnsRecordType.PTR, class: DnsClass.IN, unicastResponse: false }],
      answers: [],
      authorities: [],
      additionals: [],
    };
    mdns.logMdnsMessage(msg);
    mdns.deviceQueries.set('1.2.3.4', { rinfo: mockRinfo, query: msg });
    mdns.deviceResponses.set('1.2.3.4', { rinfo: mockRinfo, response: msg, dataPTR: 'foo.local' });
    mdns.logDevices();
    expect(loggerInfoSpy).toHaveBeenCalled();
  });

  it('should handle errors in onMessage', () => {
    const badMsg = Buffer.from([0, 1, 2]);
    mdns.onMessage(badMsg, mockRinfo);
    expect(loggerErrorSpy).toHaveBeenCalled();
  });

  it('should handle onMessage when decodeMdnsMessage throws a non-Error', () => {
    const saved = (mdns as any).decodeMdnsMessage;
    (mdns as any).decodeMdnsMessage = (): any => {
      throw new Error('boom');
    };

    mdns.onMessage(Buffer.alloc(12), mockRinfo);

    (mdns as any).decodeMdnsMessage = saved;
    expect(loggerErrorSpy).toHaveBeenCalledWith('Error decoding mDNS message: boom');
  });

  it('should handle onMessage response when answers are undefined (fallback ptr branch)', () => {
    const saved = (mdns as any).decodeMdnsMessage;
    (mdns as any).decodeMdnsMessage = (): any => ({
      id: 0,
      qr: 1,
      opcode: 0,
      aa: false,
      tc: false,
      rd: false,
      ra: false,
      z: 0,
      rcode: 0,
      qdCount: 0,
      anCount: 0,
      nsCount: 0,
      arCount: 0,
      answers: undefined,
      questions: undefined,
      authorities: undefined,
      additionals: undefined,
    });

    mdns.onMessage(Buffer.alloc(12), mockRinfo);

    (mdns as any).decodeMdnsMessage = saved;
    expect(mdns.deviceResponses.has('1.2.3.4')).toBe(true);
    expect(mdns.deviceResponses.get('1.2.3.4')?.dataPTR).toBeUndefined();
  });

  it('should reject decoded names that encodeDnsName would not accept', () => {
    // Five 60-byte labels: 1 + 5 * 61 = 306 bytes
    const label = Buffer.concat([Buffer.from([60]), Buffer.alloc(60, 0x61)]);
    expect(() => mdns.decodeDnsName(Buffer.concat([label, label, label, label, label, Buffer.from([0])]), 0)).toThrow('DNS name exceeds 255 bytes');
    // RFC 6762 Appendix C: 255 bytes without the terminating zero byte are allowed (64 + 64 + 64 + 63), 256 are not
    const longest = ['a'.repeat(63), 'b'.repeat(63), 'c'.repeat(63), 'd'.repeat(62)].join('.');
    expect(mdns.encodeDnsName(longest)).toHaveLength(256);
    expect(mdns.decodeDnsName(mdns.encodeDnsName(longest), 0).name).toBe(longest);
    const tooLong = Buffer.concat([mdns.encodeDnsName(longest).subarray(0, 192), Buffer.from([63]), Buffer.alloc(63, 0x64), Buffer.from([0])]);
    expect(() => mdns.decodeDnsName(tooLong, 0)).toThrow('DNS name exceeds 255 bytes');
    expect(() => mdns.encodeDnsName(`${longest}d`)).toThrow('DNS name exceeds 255 bytes');
    // Invalid UTF-8 bytes decode to 3-byte replacement characters: 22 * 3 = 66 bytes
    expect(() => mdns.decodeDnsName(Buffer.concat([Buffer.from([22]), Buffer.alloc(22, 0xff), Buffer.from([0])]), 0)).toThrow('Invalid DNS label length');
  });

  it('should handle decodeDnsName error cases', () => {
    // Test iterations limit
    const malformedMsg = Buffer.alloc(10);
    malformedMsg[0] = 0xc0; // Pointer
    malformedMsg[1] = 0x00; // Points to beginning (creates loop)
    expect(() => mdns.decodeDnsName(malformedMsg, 0)).toThrow('Too many iterations while decoding DNS name');

    // Test offset exceeds buffer length
    const shortMsg = Buffer.from([5]); // Expects 5 more bytes but buffer ends
    expect(() => mdns.decodeDnsName(shortMsg, 0)).toThrow('Label length exceeds buffer bounds while decoding DNS name');

    // Test incomplete pointer
    const incompletePointer = Buffer.from([0xc0]); // Pointer without second byte
    expect(() => mdns.decodeDnsName(incompletePointer, 0)).toThrow('Incomplete pointer encountered while decoding DNS name');

    // Test offset bounds
    const emptyMsg = Buffer.alloc(0);
    expect(() => mdns.decodeDnsName(emptyMsg, 0)).toThrow('Offset exceeds buffer length while decoding DNS name');
  });

  it('should decode a compressed DNS name and return originalOffset when jumped', () => {
    // Build: [3]foo[0] then pointer back to 0
    const buf = Buffer.from([3, 0x66, 0x6f, 0x6f, 0x00, 0xc0, 0x00]);
    const decoded = mdns.decodeDnsName(buf, 5);
    expect(decoded.name).toBe('foo');
    expect(decoded.newOffset).toBe(7);
  });

  it('should handle all DNS class types in string conversion', () => {
    // Test CH class
    expect(mdns.dnsResponseClassToString(DnsClass.CH)).toBe('CH');
    expect(mdns.dnsQuestionClassToString(DnsClass.CH)).toBe('CH');

    // Test HS class
    expect(mdns.dnsResponseClassToString(DnsClass.HS)).toBe('HS');
    expect(mdns.dnsQuestionClassToString(DnsClass.HS)).toBe('HS');

    // Test ANY class
    expect(mdns.dnsResponseClassToString(DnsClass.ANY)).toBe('ANY');
    expect(mdns.dnsQuestionClassToString(DnsClass.ANY)).toBe('ANY');

    // Test CH with FLUSH flag
    // oxlint-disable-next-line no-bitwise
    expect(mdns.dnsResponseClassToString(DnsClass.CH | DnsClassFlag.FLUSH)).toBe('CH|FLUSH');

    // Test CH with QU flag
    // oxlint-disable-next-line no-bitwise
    expect(mdns.dnsQuestionClassToString(DnsClass.CH | DnsClassFlag.QU)).toBe('CH|QU');

    // Test unknown class (line 720) - should use default case
    expect(mdns.dnsResponseClassToString(999)).toBe('CLASS999');
    expect(mdns.dnsQuestionClassToString(999)).toBe('CLASS999');
  });

  it('should handle sendQuery error callback', () => {
    // Mock socket to call callback with error
    mockSocket.send = vi.fn<(...args: any[]) => void>((...args) => {
      const cb = args[args.length - 1];
      if (typeof cb === 'function') cb(new Error('Network error'));
    });
    mdns.on('error', () => {
      //
    });
    mdns.sendQuery([{ name: 'foo.local', type: DnsRecordType.PTR, class: DnsClass.IN }]);
    expect(mockSocket.send).toHaveBeenCalled();
    expect(loggerErrorSpy).toHaveBeenCalledWith('Dgram mDNS server failed to send query message: Network error');
  });

  it('should handle sendQuery error callback with non-Error value', () => {
    mockSocket.send = vi.fn<(...args: any[]) => void>((...args) => {
      const cb = args[args.length - 1];
      if (typeof cb === 'function') cb('Network error');
    });
    mdns.on('error', () => {
      // swallow
    });
    mdns.sendQuery([{ name: 'foo.local', type: DnsRecordType.PTR, class: DnsClass.IN }]);
    expect(loggerErrorSpy).toHaveBeenCalledWith('Dgram mDNS server failed to send query message: Network error');
  });

  it('should handle sendQuery error callback without error listener', () => {
    mockSocket.send = vi.fn<(...args: any[]) => void>((...args) => {
      const cb = args[args.length - 1];
      if (typeof cb === 'function') cb(new Error('Network error'));
    });
    expect(() => mdns.sendQuery([{ name: 'foo.local', type: DnsRecordType.PTR, class: DnsClass.IN }])).not.toThrow();
    expect(loggerErrorSpy).toHaveBeenCalledWith('Dgram mDNS server failed to send query message: Network error');
  });

  it('should set QU bit when sending query with unicastResponse=true', () => {
    const query = mdns.sendQuery([{ name: 'foo.local', type: DnsRecordType.PTR, class: DnsClass.IN, unicastResponse: true }]);
    const decoded = mdns.decodeMdnsMessage(query);
    expect(decoded.questions?.[0].class).toBe(DnsClass.IN);
    expect(decoded.questions?.[0].unicastResponse).toBe(true);
  });

  it('should skip verbose logging in sendQuery/sendResponse when no -v/--verbose flags are present', () => {
    const savedArgv = [...process.argv];
    try {
      process.argv = ['node', 'jest'];

      mdns.sendQuery([{ name: 'foo.local', type: DnsRecordType.PTR, class: DnsClass.IN }]);
      const rdata = mdns.encodeDnsName('foo.local');
      mdns.sendResponse([{ name: 'foo.local', rtype: DnsRecordType.PTR, rclass: DnsClass.IN, ttl: 120, rdata }]);
      expect(loggerInfoSpy).not.toHaveBeenCalled();
    } finally {
      process.argv = savedArgv;
    }
  });

  it('should handle sendResponse error callback', () => {
    // Mock socket to call callback with error
    mockSocket.send = vi.fn<(...args: any[]) => void>((...args) => {
      const cb = args[args.length - 1];
      if (typeof cb === 'function') cb(new Error('Send failed'));
    });
    mdns.on('error', () => {
      //
    });

    const rdata = mdns.encodeDnsName('foo.local');
    mdns.sendResponse([{ name: 'foo.local', rtype: DnsRecordType.PTR, rclass: DnsClass.IN, ttl: 120, rdata }]);
    expect(mockSocket.send).toHaveBeenCalled();
    expect(loggerErrorSpy).toHaveBeenCalled();
  });

  it('should handle sendResponse error callback with non-Error value', () => {
    mockSocket.send = vi.fn<(...args: any[]) => void>((...args) => {
      const cb = args[args.length - 1];
      if (typeof cb === 'function') cb('Network error');
    });
    mdns.on('error', () => {
      // swallow
    });

    const rdata = mdns.encodeDnsName('foo.local');
    mdns.sendResponse([{ name: 'foo.local', rtype: DnsRecordType.PTR, rclass: DnsClass.IN, ttl: 120, rdata }]);
    expect(loggerErrorSpy).toHaveBeenCalledWith('Dgram mDNS server failed to send response message: Network error');
  });

  it('should handle sendResponse error callback without error listener', () => {
    mockSocket.send = vi.fn<(...args: any[]) => void>((...args) => {
      const cb = args[args.length - 1];
      if (typeof cb === 'function') cb(new Error('Send failed'));
    });
    const rdata = mdns.encodeDnsName('foo.local');
    expect(() => mdns.sendResponse([{ name: 'foo.local', rtype: DnsRecordType.PTR, rclass: DnsClass.IN, ttl: 120, rdata }])).not.toThrow();
    expect(loggerErrorSpy).toHaveBeenCalledWith('Dgram mDNS server failed to send response message: Send failed');
  });

  it('should cover logDevices sorting fallbacks for uneven IPv4 and IPv6 ::', () => {
    const dummyMsg: any = {
      id: 0,
      qr: 0,
      opcode: 0,
      aa: false,
      tc: false,
      rd: false,
      ra: false,
      z: 0,
      rcode: 0,
      qdCount: 0,
      anCount: 0,
      nsCount: 0,
      arCount: 0,
      questions: [],
      answers: [],
      authorities: [],
      additionals: [],
    };

    // Include zero octets and a shorter address so (partsA[i] || 0) and (partsB[i] || 0)
    // can both take the RHS branch depending on sort comparison order.
    mdns.deviceQueries.clear();
    mdns.deviceQueries.set('1.2.3.4', { rinfo: mockRinfo, query: dummyMsg });
    mdns.deviceQueries.set('0.0.0.0', { rinfo: mockRinfo, query: dummyMsg });
    mdns.deviceQueries.set('1.2.3', { rinfo: mockRinfo, query: dummyMsg });

    mdns.deviceResponses.set('fe80::1', { rinfo: mockRinfo, response: dummyMsg, dataPTR: 'x' });
    mdns.deviceResponses.set('fe80::2', { rinfo: mockRinfo, response: dummyMsg, dataPTR: 'y' });

    mdns.logDevices();

    // Run again with a different insertion order to force different (A,B) comparisons.
    mdns.deviceQueries.clear();
    mdns.deviceQueries.set('0.0.0.0', { rinfo: mockRinfo, query: dummyMsg });
    mdns.deviceQueries.set('1.2.3', { rinfo: mockRinfo, query: dummyMsg });
    mdns.deviceQueries.set('1.2.3.4', { rinfo: mockRinfo, query: dummyMsg });
    mdns.logDevices();

    expect(loggerInfoSpy).toHaveBeenCalled();
  });

  it('should keep logDevices entries whose addresses compare as numerically equal', () => {
    const dummyMsg: any = { questions: [], answers: [], authorities: [], additionals: [] };

    // Distinct map keys that parse to the same numbers, so both sort comparators reach `return 0`.
    mdns.deviceQueries.clear();
    mdns.deviceQueries.set('10.0.0.1', { rinfo: mockRinfo, query: dummyMsg });
    mdns.deviceQueries.set('10.0.0.01', { rinfo: mockRinfo, query: dummyMsg });
    mdns.deviceResponses.clear();
    mdns.deviceResponses.set('fe80::1', { rinfo: mockRinfo, response: dummyMsg, dataPTR: 'x' });
    mdns.deviceResponses.set('fe80::01', { rinfo: mockRinfo, response: dummyMsg, dataPTR: 'y' });

    mdns.logDevices();

    for (const address of ['10.0.0.1', '10.0.0.01', 'fe80::1', 'fe80::01']) {
      expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining(address));
    }
  });

  it('should handle response messages in onMessage', () => {
    // Create a response message (QR=1)
    const header = Buffer.alloc(12);
    header.writeUInt16BE(0, 0); // id
    header.writeUInt16BE(0x8000, 2); // flags with QR=1 (response)
    header.writeUInt16BE(1, 4); // qdcount
    header.writeUInt16BE(1, 6); // ancount
    header.writeUInt16BE(0, 8); // nsCount
    header.writeUInt16BE(1, 10); // arCount

    // Create a question record
    const qname = mdns.encodeDnsName('_matter._tcp.local');
    const question = Buffer.concat([qname, Buffer.from([0, DnsRecordType.PTR, 0, DnsClass.IN])]);

    // Create an answer record
    const name = mdns.encodeDnsName('_shelly._tcp.local');
    const answerData = mdns.encodeDnsName('test-device._shelly._tcp.local');
    const answer = Buffer.concat([name, Buffer.from([0, DnsRecordType.PTR, 0, DnsClass.IN, 0, 0, 0, 120, 0, answerData.length]), answerData]);

    const responseMsg = Buffer.concat([header, question, answer, answer]);

    mdns.onMessage(responseMsg, mockRinfo);

    expect(mdns.deviceResponses.has('1.2.3.4')).toBe(true);
    const stored = mdns.deviceResponses.get('1.2.3.4');
    expect(stored?.dataPTR).toBe('test-device._shelly._tcp.local');

    mdns.filters.push('test-device._shelly._tcp.local');
    mdns.onMessage(responseMsg, mockRinfo);
    mdns.filters = [];

    mdns.filters.push('nope-device._shelly._tcp.local');
    mdns.onMessage(responseMsg, mockRinfo);
    expect(loggerDebugSpy).toHaveBeenCalledWith(`mDNS message does not match any filter, ignoring.`);
    mdns.filters = [];

    mdns.ipFilters.push('1.2.3.4');
    mdns.onMessage(responseMsg, mockRinfo);
    mdns.ipFilters = [];

    mdns.ipFilters.push('100.200.3.4');
    mdns.onMessage(responseMsg, mockRinfo);
    expect(loggerDebugSpy).toHaveBeenCalledWith(`mDNS message does not match any ip filter, ignoring.`);
    mdns.ipFilters = [];
  });

  it('should decode NSEC record with bitmap data', () => {
    const nsecDomain = mdns.encodeDnsName('next.local');
    // Create bitmap data: window block 0, length 3, then 3 bytes of bitmap
    const bitmapData = Buffer.from([0, 3, 0x80, 0x40, 0x20]); // Sets bits for types 0, 9, 18
    const nsec = Buffer.concat([
      mdns.encodeDnsName('foo.local'),
      Buffer.from([0, DnsRecordType.NSEC, 0, DnsClass.IN, 0, 0, 0, 1, 0, nsecDomain.length + bitmapData.length]),
      nsecDomain,
      bitmapData,
    ]);

    const { record } = mdns.decodeResourceRecord(nsec, 0);
    expect(record.type).toBe(DnsRecordType.NSEC);
    expect(record.data).toEqual({ nextDomain: 'next.local', types: ['TYPE0', 'MR', 'AFSDB'] });
    expect(record.text).toBe('next.local [TYPE0, MR, AFSDB]');
  });

  it('should decode IPv6 AAAA record correctly', () => {
    // Create AAAA record with specific IPv6 address (2001:db8::1)
    const ipv6Bytes = Buffer.from([0x20, 0x01, 0x0d, 0xb8, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01]);
    const aaaa = Buffer.concat([mdns.encodeDnsName('foo.local'), Buffer.from([0, DnsRecordType.AAAA, 0, DnsClass.IN, 0, 0, 0, 1, 0, 16]), ipv6Bytes]);

    const { record } = mdns.decodeResourceRecord(aaaa, 0);
    expect(record.type).toBe(DnsRecordType.AAAA);
    expect(record.data).toBe('2001:db8:0:0:0:0:0:1');
  });

  it('should handle device sorting in logDevices', () => {
    // Add multiple devices with different IP addresses
    const devices = [
      { address: '192.168.1.10', query: { qr: 0 } as any },
      { address: '192.168.1.2', query: { qr: 0 } as any },
      { address: '10.0.0.1', query: { qr: 0 } as any },
    ];

    devices.forEach((device) => {
      const rinfo = { ...mockRinfo, address: device.address };
      mdns.deviceQueries.set(device.address, { rinfo, query: device.query });
    });

    // Add IPv6 style addresses for response sorting
    const ipv6Style = '2001:db8::1';
    const response = { qr: 1, rinfo: { ...mockRinfo, address: ipv6Style }, dataPTR: 'test' } as any;
    mdns.deviceResponses.set(ipv6Style, { rinfo: { ...mockRinfo, address: ipv6Style }, response, dataPTR: 'test' });

    mdns.logDevices();
    expect(loggerInfoSpy).toHaveBeenCalled();
  });

  it('should handle authorities and additionals in logMdnsMessage', () => {
    const msg: MdnsMessage = {
      id: 0,
      qr: 1,
      opcode: 0,
      aa: true,
      tc: false,
      rd: false,
      ra: false,
      z: 0,
      rcode: 0,
      qdCount: 0,
      anCount: 0,
      nsCount: 1,
      arCount: 1,
      questions: [],
      answers: [],
      authorities: [{ name: 'auth.local', type: DnsRecordType.NS, class: DnsClass.IN, cacheFlush: false, ttl: 300, data: 'ns.local', text: 'ns.local' }],
      additionals: [{ name: 'add.local', type: DnsRecordType.A, class: DnsClass.IN, cacheFlush: false, ttl: 60, data: '1.2.3.4', text: '1.2.3.4' }],
    };

    mdns.logMdnsMessage(msg);
    expect(loggerInfoSpy).toHaveBeenCalled();
  });

  it('should decode mDNS message with authorities and additionals', () => {
    // Create a message with authority and additional records
    const header = Buffer.alloc(12);
    header.writeUInt16BE(0, 0); // id
    header.writeUInt16BE(0x8000, 2); // flags with QR=1 (response)
    header.writeUInt16BE(0, 4); // qdcount
    header.writeUInt16BE(0, 6); // ancount
    header.writeUInt16BE(1, 8); // nscount (1 authority)
    header.writeUInt16BE(1, 10); // arcount (1 additional)

    // Create authority record (PTR instead of NS for proper decoding)
    const authName = mdns.encodeDnsName('example.local');
    const authData = mdns.encodeDnsName('ns.example.local');
    const authority = Buffer.concat([authName, Buffer.from([0, DnsRecordType.PTR, 0, DnsClass.IN, 0, 0, 1, 44, 0, authData.length]), authData]);

    // Create additional record (A)
    const addName = mdns.encodeDnsName('ns.example.local');
    const addData = Buffer.from([192, 168, 1, 1]);
    const additional = Buffer.concat([addName, Buffer.from([0, DnsRecordType.A, 0, DnsClass.IN, 0, 0, 0, 60, 0, 4]), addData]);

    const completeMsg = Buffer.concat([header, authority, additional]);
    const decoded = mdns.decodeMdnsMessage(completeMsg);

    expect(decoded.authorities).toHaveLength(1);
    expect(decoded.authorities?.[0].type).toBe(DnsRecordType.PTR);
    expect(decoded.authorities?.[0].data).toBe('ns.example.local');

    expect(decoded.additionals).toHaveLength(1);
    expect(decoded.additionals?.[0].type).toBe(DnsRecordType.A);
    expect(decoded.additionals?.[0].data).toBe('192.168.1.1');
  });

  it('should handle different PTR record types in response messages', () => {
    // Test _http._tcp.local PTR record
    const httpHeader = Buffer.alloc(12);
    httpHeader.writeUInt16BE(0, 0); // id
    httpHeader.writeUInt16BE(0x8000, 2); // flags with QR=1 (response)
    httpHeader.writeUInt16BE(0, 4); // qdcount
    httpHeader.writeUInt16BE(1, 6); // ancount

    const httpName = mdns.encodeDnsName('_http._tcp.local');
    const httpData = mdns.encodeDnsName('test-http._http._tcp.local');
    const httpAnswer = Buffer.concat([httpName, Buffer.from([0, DnsRecordType.PTR, 0, DnsClass.IN, 0, 0, 0, 120, 0, httpData.length]), httpData]);

    const httpMsg = Buffer.concat([httpHeader, httpAnswer]);
    mdns.onMessage(httpMsg, mockRinfo);

    let stored = mdns.deviceResponses.get('1.2.3.4');
    expect(stored?.dataPTR).toBe('test-http._http._tcp.local');

    // Test generic PTR record (not _shelly or _http)
    const genericHeader = Buffer.alloc(12);
    genericHeader.writeUInt16BE(0, 0); // id
    genericHeader.writeUInt16BE(0x8000, 2); // flags with QR=1 (response)
    genericHeader.writeUInt16BE(0, 4); // qdcount
    genericHeader.writeUInt16BE(1, 6); // ancount

    const genericName = mdns.encodeDnsName('_generic._tcp.local');
    const genericData = mdns.encodeDnsName('test-generic._generic._tcp.local');
    const genericAnswer = Buffer.concat([genericName, Buffer.from([0, DnsRecordType.PTR, 0, DnsClass.IN, 0, 0, 0, 120, 0, genericData.length]), genericData]);

    const genericMsg = Buffer.concat([genericHeader, genericAnswer]);
    const newRinfo = { ...mockRinfo, address: '5.6.7.8' };
    mdns.onMessage(genericMsg, newRinfo);

    stored = mdns.deviceResponses.get('5.6.7.8');
    expect(stored?.dataPTR).toBe('test-generic._generic._tcp.local');
  });

  it('should handle response messages without PTR records', () => {
    // Create response with A record (no PTR)
    const header = Buffer.alloc(12);
    header.writeUInt16BE(0, 0); // id
    header.writeUInt16BE(0x8000, 2); // flags with QR=1 (response)
    header.writeUInt16BE(0, 4); // qdcount
    header.writeUInt16BE(1, 6); // ancount

    const name = mdns.encodeDnsName('example.local');
    const answer = Buffer.concat([name, Buffer.from([0, DnsRecordType.A, 0, DnsClass.IN, 0, 0, 0, 120, 0, 4]), Buffer.from([192, 168, 1, 100])]);

    const responseMsg = Buffer.concat([header, answer]);
    const newRinfo = { ...mockRinfo, address: '9.10.11.12' };
    mdns.onMessage(responseMsg, newRinfo);

    const stored = mdns.deviceResponses.get('9.10.11.12');
    expect(stored?.dataPTR).toBe('example.local');

    // Response with an A record followed by a PTR record should still pick the PTR record
    const multiHeader = Buffer.alloc(12);
    multiHeader.writeUInt16BE(0x8000, 2);
    multiHeader.writeUInt16BE(2, 6); // ancount = 2
    const ptrName = mdns.encodeDnsName('_matterc._udp.local');
    const ptrData = mdns.encodeDnsName('node._matterc._udp.local');
    const ptrAnswer = Buffer.concat([ptrName, Buffer.from([0, DnsRecordType.PTR, 0, DnsClass.IN, 0, 0, 0, 120, 0, ptrData.length]), ptrData]);
    mdns.onMessage(Buffer.concat([multiHeader, answer, ptrAnswer]), { ...mockRinfo, address: '9.10.11.13' });
    expect(mdns.deviceResponses.get('9.10.11.13')?.dataPTR).toBe('node._matterc._udp.local');

    // Filter matching a record in authorities (e.g. probe query)
    mdns.filters.push('probe-host.local');
    loggerInfoSpy.mockClear();
    const probeQuery = mdns.sendQuery(
      [{ name: 'inst._matterc._udp.local', type: DnsRecordType.ANY, class: DnsClass.IN }],
      [],
      [{ name: 'inst._matterc._udp.local', rtype: DnsRecordType.SRV, rclass: DnsClass.IN, ttl: 120, rdata: mdns.encodeSrvRdata(0, 0, 5540, 'probe-host.local') }],
    );
    mdns.onMessage(probeQuery, { ...mockRinfo, address: '9.10.11.14' });
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('Authority:'));
    mdns.filters.length = 0;
  });

  it('should handle query messages in onMessage', () => {
    // Create a query message (QR=0)
    const header = Buffer.alloc(12);
    header.writeUInt16BE(0, 0); // id
    header.writeUInt16BE(0, 2); // flags with QR=0 (query)
    header.writeUInt16BE(1, 4); // qdcount

    const qname = mdns.encodeDnsName('_matter._tcp.local');
    const question = Buffer.concat([qname, Buffer.from([0, DnsRecordType.PTR, 0, DnsClass.IN])]);

    const queryMsg = Buffer.concat([header, question]);
    const queryRinfo = { ...mockRinfo, address: '13.14.15.16' };
    mdns.onMessage(queryMsg, queryRinfo);

    expect(mdns.deviceQueries.has('13.14.15.16')).toBe(true);
    const stored = mdns.deviceQueries.get('13.14.15.16');
    expect(stored?.query.qr).toBe(0);
    expect(stored?.query.questions?.[0].name).toBe('_matter._tcp.local');
  });

  it('should log response devices with forEach loop (lines 813-819)', () => {
    // Add multiple response devices to test the forEach logging loop
    const devices = [
      { address: '192.168.1.100', response: { qr: 1, rinfo: { family: 'IPv4', address: '192.168.1.100', port: 5353 } }, dataPTR: 'device1.local' },
      { address: '192.168.1.50', response: { qr: 1, rinfo: { family: 'IPv4', address: '192.168.1.50', port: 5353 } }, dataPTR: 'device2.local' },
      { address: '10.0.0.5', response: { qr: 1, rinfo: { family: 'IPv4', address: '10.0.0.5', port: 5353 } }, dataPTR: 'device3.local' },
    ];

    // Add devices to the responses map
    devices.forEach((device) => {
      mdns.deviceResponses.set(device.address, {
        rinfo: device.response.rinfo as dgram.RemoteInfo,
        response: device.response as any,
        dataPTR: device.dataPTR,
      });
    });

    // Call logDevices to trigger the forEach loop on lines 813-819
    mdns.logDevices();

    // Verify that the forEach loop was executed by checking log calls
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('Discovered response devices:'));
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('192.168.1.100'));
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('192.168.1.50'));
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('10.0.0.5'));
    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('PTR'));
  });

  it('should cover return 0 in sort comparison (line 819)', () => {
    // Add two devices with same IP to trigger return 0 in sort comparison
    mdns.deviceResponses.set('192.168.1.100', {
      rinfo: { family: 'IPv4', address: '192.168.1.100', port: 5353 } as dgram.RemoteInfo,
      response: { qr: 1 } as any,
      dataPTR: 'device1.local',
    });

    // Add another entry with exactly the same IP address to force comparison to return 0
    mdns.deviceResponses.set('192.168.1.100', {
      rinfo: { family: 'IPv4', address: '192.168.1.100', port: 5354 } as dgram.RemoteInfo,
      response: { qr: 1 } as any,
      dataPTR: 'device2.local',
    });

    // Add devices with identical hex-parsed addresses to trigger the return 0 case
    mdns.deviceResponses.set('c0:a8:01:64', {
      rinfo: { family: 'IPv4', address: 'c0:a8:01:64', port: 5353 } as dgram.RemoteInfo,
      response: { qr: 1 } as any,
      dataPTR: 'device3.local',
    });

    mdns.deviceResponses.set('c0:a8:01:64', {
      rinfo: { family: 'IPv4', address: 'c0:a8:01:64', port: 5354 } as dgram.RemoteInfo,
      response: { qr: 1 } as any,
      dataPTR: 'device4.local',
    });

    // Call logDevices to trigger sorting and the return 0 case
    mdns.logDevices();

    expect(loggerInfoSpy).toHaveBeenCalledWith(expect.stringContaining('Discovered response devices:'));
  });

  describe('DNS name escapes and limits (RFC 6763 § 4.3)', () => {
    it('should reject a label longer than 63 bytes while decoding', () => {
      const msg = Buffer.concat([Buffer.from([64]), Buffer.alloc(64, 0x61), Buffer.from([0])]);
      expect(() => mdns.decodeDnsName(msg, 0)).toThrow('Invalid DNS label length');
    });

    it('should reject an incomplete escape, empty and oversized labels and names over 255 bytes', () => {
      expect(() => mdns.encodeDnsName('foo\\')).toThrow('Incomplete DNS name escape');
      expect(() => mdns.encodeDnsName('foo..local')).toThrow('Invalid DNS label length');
      expect(() => mdns.encodeDnsName(`${'a'.repeat(64)}.local`)).toThrow('Invalid DNS label length');
      expect(() => mdns.encodeDnsName(Array.from({ length: 5 }, () => 'a'.repeat(60)).join('.'))).toThrow('DNS name exceeds 255 bytes');
    });

    it('should round trip escaped dots and backslashes', () => {
      const name = 'My\\.Device\\\\1._http._tcp.local';
      expect(mdns.decodeDnsName(mdns.encodeDnsName(name), 0).name).toBe(name);
    });
  });
});
