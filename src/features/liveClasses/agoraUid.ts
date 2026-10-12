/**
 * The Agora uid the `agora-rtc-token` Edge Function issues for a user uuid (FNV-1a, 1..2^31-1).
 *
 * A copy of `deriveAgoraUid` in supabase/functions/agora-rtc-token/logic.ts (agoraUid.test.ts pins
 * the two together). The client needs it to recognise a remote video tile — which only carries a
 * numeric uid — as a person, e.g. to hide and mute someone the viewer has blocked.
 */
export function agoraUidFor(userId: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < userId.length; i += 1) {
    hash ^= userId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return (hash % 2147483647) + 1;
}
