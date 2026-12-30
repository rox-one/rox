/** A one-time code a signed-in device shows as a QR code. */
export type DeviceLink = {
  requestId: string;
  code: string;
  /** Milliseconds since the epoch. */
  expiresAt: number;
};

/** A new device that waits for the person's answer. */
export type WaitingDevice = {
  id: string;
  /** The number both devices show. */
  matchCode: string;
  userAgent: string | undefined;
};

/** What the person sees while a device is being connected with a QR code. */
export type DeviceLinkState =
  | { t: 'preparing' }
  | { t: 'code'; code: string }
  /** The new device scanned the code and shows `device.matchCode`. */
  | { t: 'asking'; device: WaitingDevice; failed: boolean }
  | { t: 'connected' }
  /** Nobody scanned the code, or the new device stopped waiting. */
  | { t: 'expired' }
  | { t: 'declined' }
  | { t: 'unavailable' }
  | { t: 'failed' };

export type CreateLinkResult =
  | { t: 'created'; link: DeviceLink }
  /** This account or this server does not connect devices with a code. */
  | { t: 'unavailable' }
  | { t: 'failed' };

/** What a signed-in device needs to let a new one in. */
export type SignedInDeviceSource = {
  createLink(): Promise<CreateLinkResult>;
  /** Nothing when the list could not be read. */
  waitingDevices(): Promise<WaitingDevice[] | undefined>;
  /** `gone` when the device is not waiting any more. */
  answer(
    id: string,
    decision: 'approve' | 'decline'
  ): Promise<'done' | 'gone' | 'failed'>;
};

export type NewDeviceStatus = 'waiting' | 'signed-in' | 'declined' | 'expired';

export type LinkResult<T> =
  | { t: 'ok'; value: T }
  /** The code expired or was used. */
  | { t: 'gone' }
  | { t: 'failed' };

/** What a device that scanned a code needs to be let in. */
export type ScannedDeviceSource = {
  /** Whose account the code belongs to. Does not spend the code. */
  linkOwner(code: string): Promise<LinkResult<{ name: string }>>;
  /** Spends the code and asks the signed-in device. */
  claim(
    code: string
  ): Promise<LinkResult<{ secret: string; matchCode: string }>>;
  /** Signs this device in once it was approved. Nothing when unreachable. */
  check(secret: string): Promise<NewDeviceStatus | undefined>;
};
