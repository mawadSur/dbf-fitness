import { deriveAgoraUid } from '../../../supabase/functions/agora-rtc-token/logic';
import { agoraUidFor } from './agoraUid';

describe('agoraUidFor', () => {
  it.each([
    '11111111-1111-4111-8111-111111111111',
    '7a350000-0000-4000-8000-000000000001',
    'ffffffff-ffff-4fff-bfff-ffffffffffff',
    'u-sam',
  ])('matches the uid the token function issues for %s', (id) => {
    expect(agoraUidFor(id)).toBe(deriveAgoraUid(id));
    expect(agoraUidFor(id)).toBeGreaterThan(0);
  });
});
