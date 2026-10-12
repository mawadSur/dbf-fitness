import { renderHook } from '@testing-library/react-native';

import { createMockPurchasesService } from '../../services/purchases/mockPurchasesService';
import { usePurchasesIdentity } from './usePurchasesIdentity';

function fakeService() {
  return { ...createMockPurchasesService(), logIn: jest.fn(async () => undefined), logOut: jest.fn(async () => undefined) };
}

describe('usePurchasesIdentity', () => {
  it('logs RevenueCat in as the Supabase user id', async () => {
    const service = fakeService();
    await renderHook(() => usePurchasesIdentity('user-1', service));
    expect(service.logIn).toHaveBeenCalledWith('user-1');
    expect(service.logOut).not.toHaveBeenCalled();
  });

  it('logs out on sign-out (unmount) and on an account switch', async () => {
    const service = fakeService();
    const hook = await renderHook(({ id }: { id: string | null }) => usePurchasesIdentity(id, service), {
      initialProps: { id: 'user-1' },
    });

    await hook.rerender({ id: 'user-2' });
    expect(service.logOut).toHaveBeenCalledTimes(1);
    expect(service.logIn).toHaveBeenLastCalledWith('user-2');

    await hook.unmount();
    expect(service.logOut).toHaveBeenCalledTimes(2);
  });

  it('does nothing without a user', async () => {
    const service = fakeService();
    await renderHook(() => usePurchasesIdentity(null, service));
    expect(service.logIn).not.toHaveBeenCalled();
  });
});
