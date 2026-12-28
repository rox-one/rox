import { beforeEach, expect, it } from 'vitest';
import {
  claimAutomaticBrowserSignIn,
  forgetSignOutByChoice,
  rememberSignOutByChoice,
} from './automatic-browser-sign-in';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

/** Quitting the app drops session storage and keeps local storage. */
const relaunch = () => sessionStorage.clear();

it('opens the browser once per launch', () => {
  expect(claimAutomaticBrowserSignIn()).toBe(true);
  expect(claimAutomaticBrowserSignIn()).toBe(false);
  relaunch();
  expect(claimAutomaticBrowserSignIn()).toBe(true);
});

it('stays quiet after a sign-out until the next sign-in', () => {
  rememberSignOutByChoice();
  expect(claimAutomaticBrowserSignIn()).toBe(false);
  relaunch();
  expect(claimAutomaticBrowserSignIn()).toBe(false);
  forgetSignOutByChoice();
  expect(claimAutomaticBrowserSignIn()).toBe(true);
});
