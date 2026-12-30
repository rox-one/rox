import { fireAndForget } from '@core/util/fireAndForget';
import { queryClient } from '@queries/client';
import { createConnectionWebsocketEffect } from '@service-connection/websocket';
import { useQuery } from '@tanstack/solid-query';
import type { Accessor } from 'solid-js';
import { deviceSignInKeys } from './keys';
import { signedInDeviceSource } from './requests';

async function fetchWaitingDevices() {
  const devices = await signedInDeviceSource.waitingDevices();
  if (!devices) throw new Error('Could not read the waiting devices');
  return devices;
}

const waitingDevicesOptions = (userId: string | undefined) => ({
  queryKey: deviceSignInKeys.waiting(userId ?? '').queryKey,
  queryFn: fetchWaitingDevices,
  enabled: !!userId,
  // Coming back to this device to answer is the moment to look, in case the
  // message about the request never arrived.
  staleTime: 0,
  refetchOnMount: 'always' as const,
  refetchOnWindowFocus: 'always' as const,
  retry: false,
});

/** New devices that wait for this person's answer. */
export const useWaitingDevicesQuery = (userId: Accessor<string | undefined>) =>
  useQuery(() => waitingDevicesOptions(userId()));

export const refreshWaitingDevices = () =>
  queryClient.invalidateQueries({ queryKey: deviceSignInKeys.waiting._def });

/** Looks again when the server says a request came, was answered or left. */
export function useWaitingDevicesSync() {
  createConnectionWebsocketEffect((message) => {
    if (message.type === 'device_sign_in_changed')
      fireAndForget(refreshWaitingDevices(), 'device-sign-in');
  });
}
