import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import ClassScreen from '../../../app/(tabs)/community/live/[classId]';
import type { VideoParticipant, VideoService } from '../../services/video';
import { fetchRtcCredentials } from '../../services/video/credentials';
import { blockUser, fetchMyBlocks } from '../community/api';
import { useSubscriptionState } from '../subscriptions/useSubscriptionState';
import { agoraUidFor } from './agoraUid';
import { fetchCurrentMember, fetchLiveClass } from './api';

// Blocking someone from inside a live class must take them off this screen: their video tile,
// their presence entry, and (through the adapter) their audio and video streams.

const CLASS_ID = '88888888-8888-8888-8888-888888888888';
const ME = { id: 'u-jordan', fullName: 'Jordan Lee', role: 'member' as const };
const SAM = { userId: 'u-sam', fullName: 'Sam Reed' };
const mockSamUid = agoraUidFor(SAM.userId);

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => ({ classId: '88888888-8888-8888-8888-888888888888' }),
}));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../../services/supabase/client', () => ({ supabase: {} }));
jest.mock('../../services/video/credentials', () => ({
  ...jest.requireActual('../../services/video/credentials'),
  fetchRtcCredentials: jest.fn(),
}));
jest.mock('../subscriptions/useSubscriptionState', () => ({
  SUBSCRIPTION_STATE_QUERY_KEY: ['subscription', 'state'],
  useSubscriptionState: jest.fn(),
}));
jest.mock('./api', () => ({
  fetchLiveClass: jest.fn(),
  fetchCurrentMember: jest.fn(),
  recordJoin: jest.fn().mockResolvedValue(undefined),
  recordLeave: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('./usePushRegistration', () => ({ usePushRegistration: jest.fn() }));
jest.mock('./useLiveClassPresence', () => ({
  useLiveClassPresence: () => ({
    participants: [
      { userId: 'u-jordan', fullName: 'Jordan Lee' },
      { userId: 'u-sam', fullName: 'Sam Reed' },
    ],
    unavailable: false,
  }),
}));
jest.mock('../community/api', () => ({
  BLOCKED_PEOPLE_QUERY_KEY: ['community', 'blocks'],
  blockUser: jest.fn(),
  reportUser: jest.fn(),
  fetchMyBlocks: jest.fn(),
}));

/** A live-mode adapter with one remote participant (Sam, by the uid the token function issues). */
const mockVideo = { setBlockedUids: jest.fn() };
jest.mock('../../services/video', () => {
  const actual = jest.requireActual('../../services/video');
  return {
    ...actual,
    createVideoService: (): VideoService => {
      let listener: ((participants: VideoParticipant[]) => void) | null = null;
      return {
        async join(channelName: string) {
          const participants: VideoParticipant[] = [
            { id: 'local', displayName: 'Jordan camera', isLocal: true, isMuted: false, isCameraOff: false, uid: 0 },
            {
              id: `uid:${mockSamUid}`,
              displayName: 'Sam on camera',
              isLocal: false,
              isMuted: false,
              isCameraOff: false,
              uid: mockSamUid,
            },
          ];
          listener?.(participants);
          return { channelName, participants };
        },
        leave: async () => undefined,
        toggleMute: async () => false,
        toggleCamera: async () => false,
        onParticipantsChanged(next) {
          listener = next;
          return () => {
            listener = null;
          };
        },
        setBlockedUids: (uids) => mockVideo.setBlockedUids(uids),
      };
    },
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  (fetchCurrentMember as jest.Mock).mockResolvedValue(ME);
  (fetchLiveClass as jest.Mock).mockResolvedValue({
    id: CLASS_ID,
    title: 'Saturday Conditioning',
    starts_at: new Date(Date.now() - 60_000).toISOString(),
    status: 'live',
    agora_channel_name: 'dbf-demo',
    coach_id: 'u-dana',
  });
  (useSubscriptionState as jest.Mock).mockReturnValue({
    data: { state: 'active', currentPeriodEnd: null, daysOverdue: 0, graceDaysLeft: 0 },
  });
  (fetchRtcCredentials as jest.Mock).mockResolvedValue({
    mode: 'live',
    app_id: 'app',
    channel: 'dbf-demo',
    uid: agoraUidFor(ME.id),
    token: 't',
    expires_at: null,
    subscription: { state: 'active', days_overdue: 0, grace_days_left: 0 },
  });
  (fetchMyBlocks as jest.Mock).mockResolvedValue([]);
  (blockUser as jest.Mock).mockResolvedValue(undefined);
});

async function joinClass() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  await render(
    <QueryClientProvider client={client}>
      <ClassScreen />
    </QueryClientProvider>,
  );
  await fireEvent.press(await screen.findByLabelText('Join class'));
  expect(await screen.findByText('Sam on camera')).toBeTruthy();
}

describe('blocking from inside a live class', () => {
  it('removes the blocked person\'s tile and presence entry, and stops their streams', async () => {
    await joinClass();
    expect(screen.getByText(SAM.fullName)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('live-moderation-open'));
    await fireEvent.press(screen.getByLabelText(`Block ${SAM.fullName}`));
    // The server now lists Sam among the viewer's blocks (the refetch after the mutation).
    (fetchMyBlocks as jest.Mock).mockResolvedValue([{ id: SAM.userId, fullName: SAM.fullName, blockedAt: null }]);
    await fireEvent.press(screen.getByLabelText(`Yes, block ${SAM.fullName}`));

    await waitFor(() => expect(screen.queryByText('Sam on camera')).toBeNull());
    expect(blockUser).toHaveBeenCalledWith(SAM.userId);
    expect(screen.queryByText(SAM.fullName)).toBeNull();
    expect(screen.getByTestId('live-moderation-blocked')).toBeTruthy();
    expect(mockVideo.setBlockedUids).toHaveBeenLastCalledWith([mockSamUid]);
    // The viewer's own tile stays.
    expect(screen.getByText('Jordan camera (you)')).toBeTruthy();
  });

  it('someone blocked before the class never appears in it', async () => {
    (fetchMyBlocks as jest.Mock).mockResolvedValue([{ id: SAM.userId, fullName: SAM.fullName, blockedAt: null }]);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    await render(
      <QueryClientProvider client={client}>
        <ClassScreen />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(mockVideo.setBlockedUids).toHaveBeenLastCalledWith([mockSamUid]));
    await fireEvent.press(await screen.findByLabelText('Join class'));
    expect(await screen.findByText('Jordan camera (you)')).toBeTruthy();
    expect(screen.queryByText('Sam on camera')).toBeNull();
    expect(screen.queryByText(SAM.fullName)).toBeNull();
    // Alone in the room as far as the viewer is concerned: no one to report.
    expect(screen.queryByTestId('live-moderation')).toBeNull();
  });
});
