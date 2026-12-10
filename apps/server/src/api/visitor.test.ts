import { describe, expect, it } from "vitest";
import { visitorKey } from "./visitor.ts";

describe("who counts as one visitor", () => {
  it("an IPv4 address is one visitor", () => {
    expect(visitorKey("203.0.113.7")).toBe("203.0.113.7");
    expect(visitorKey("203.0.113.8")).not.toBe(visitorKey("203.0.113.7"));
  });

  it("IPv6 addresses in the same /64 block are one visitor, so switching addresses doesn't help", () => {
    const home = visitorKey("2001:db8:1:2:aaaa:bbbb:cccc:dddd");
    expect(visitorKey("2001:db8:1:2:1111:2222:3333:4444")).toBe(home);
    expect(visitorKey("2001:db8:1:2::1")).toBe(home);
    expect(home).toBe("2001:db8:1:2::/64");
  });

  it("IPv6 addresses in different blocks are different visitors", () => {
    expect(visitorKey("2001:db8:1:3::1")).not.toBe(visitorKey("2001:db8:1:2::1"));
  });

  it("the same address written differently is the same visitor", () => {
    expect(visitorKey("2001:0DB8:0001:0002::0001")).toBe(visitorKey("2001:db8:1:2::1"));
    expect(visitorKey("2001:db8::")).toBe("2001:db8:0:0::/64");
    expect(visitorKey("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
  });

  it("an IPv4 address written as IPv6 counts as that IPv4 address", () => {
    expect(visitorKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });

  it("leaves anything that isn't an IP address as it is", () => {
    expect(visitorKey("unknown")).toBe("unknown");
    expect(visitorKey("not:an:address")).toBe("not:an:address");
    expect(visitorKey("1::2::3")).toBe("1::2::3");
  });
});
