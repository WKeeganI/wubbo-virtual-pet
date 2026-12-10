/*
 * Who counts as one visitor, for the limits on interactions and live streams.
 *
 * An IPv4 address is one visitor. IPv6 is different: every home and phone network is given a
 * whole block of addresses (a "/64": the first half of the address is the network, the second
 * half is free), and devices use several of them, changing them for privacy. Counting each
 * full IPv6 address separately would let anyone dodge the limits just by switching addresses
 * (a Mac does it by itself), so IPv6 visitors are counted by their /64 block instead.
 */

/**
 * The key a visitor is counted under: an IPv4 address as it is, an IPv6 address as its /64
 * block (e.g. "2001:db8:1:2::/64"), and an IPv4 address written as IPv6 ("::ffff:1.2.3.4")
 * as plain IPv4. Anything that isn't an IP address is returned unchanged.
 */
export function visitorKey(address: string): string {
  const value = address.trim().toLowerCase();
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(value);
  if (mapped?.[1] !== undefined) return mapped[1];
  if (!value.includes(":")) return value;
  const groups = ipv6Groups(value);
  return groups === null ? value : `${groups.slice(0, 4).join(":")}::/64`;
}

/** An IPv6 address's eight groups, written out in full ("::" expanded), or null if invalid. */
function ipv6Groups(address: string): string[] | null {
  // A zone ("fe80::1%eth0") names a local interface: not part of the address.
  const [withoutZone = ""] = address.split("%");
  const halves = withoutZone.split("::");
  if (halves.length > 2) return null;
  const [before = "", after = ""] = halves;
  const head = before === "" ? [] : before.split(":");
  const tail = after === "" ? [] : after.split(":");
  const missing = 8 - head.length - tail.length;
  // Without "::" all eight groups must be there; with it, it stands for at least one.
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const groups = [
    ...head,
    ...Array.from({ length: halves.length === 2 ? missing : 0 }, () => "0"),
    ...tail,
  ];
  if (!groups.every((group) => /^[0-9a-f]{1,4}$/.test(group))) return null;
  // Leading zeros don't change a group: "0db8" and "db8" are the same.
  return groups.map((group) => group.replace(/^0+(?=.)/, ""));
}
