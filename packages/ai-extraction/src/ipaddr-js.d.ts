// Minimal ambient types for `ipaddr.js` (the package ships no .d.ts and
// `@types/ipaddr.js` is intentionally not a dependency). Only the surface used
// by `image-fetch.ts` is declared.
declare module 'ipaddr.js' {
  type Range =
    | 'unicast'
    | 'private'
    | 'reserved'
    | 'loopback'
    | 'linkLocal'
    | 'uniqueLocal'
    | 'multicast'
    | 'unspecified'
    | 'broadcast'
    | 'carrierGradeNat';

  interface IPv4 {
    range(): Range;
    toString(): string;
    toByteArray(): number[];
    octets: number[];
  }

  interface IPv6 {
    range(): Range;
    toString(): string;
    toByteArray(): number[];
    segments: number[];
  }

  interface IpAddr {
    process(addr: string): IPv4 | IPv6;
    parse(addr: string): IPv4 | IPv6;
    parseCIDR(addr: string): [IPv4 | IPv6, number];
    isValid(addr: string): boolean;
    isValidCIDR(addr: string): boolean;
    fromByteArray(bytes: number[]): IPv4 | IPv6;
    subnetMatch(
      addr: IPv4 | IPv6,
      rangeList: Record<string, unknown>,
      first?: string,
    ): string;
  }

  const ipaddr: IpAddr;
  export default ipaddr;
}
