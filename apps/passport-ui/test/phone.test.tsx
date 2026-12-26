// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '../src/api';
import { PhonePage } from '../src/pages/Phone';
import { a11yViolations, fakeApi, META, renderApp } from './harness';

const started = { change_id: 'C1', status: 'pending', expires_in: 600, current_code_required: false };

describe('Phone number change page', () => {
  it('sends the codes, asks for the new-number code, applies and shows the masked result', async () => {
    const a = fakeApi({
      startPhoneChange: async () => started,
      verifyPhoneChange: async () => ({ status: 'applied', sub: 'S1', phone_masked: '+20 *** 0002', other_sessions_revoked: true }),
    });
    const { container } = renderApp(<PhonePage />, { api: a, path: '/account/phone' });
    expect(await screen.findByLabelText('New mobile number')).toBeInTheDocument();
    expect(await a11yViolations(container)).toEqual([]);
    await userEvent.type(screen.getByLabelText('New mobile number'), '+201000000002');
    await userEvent.click(screen.getByRole('button', { name: 'Send codes' }));
    await waitFor(() => expect(a.startPhoneChange).toHaveBeenCalledWith('+201000000002'));
    expect(await screen.findByText(/We sent a code to \+201000000002/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Code sent to your current number')).not.toBeInTheDocument(); // a second factor was used: no current-number code
    const confirm = screen.getByRole('button', { name: 'Change my number' });
    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Code sent to the new number'), '123456');
    await userEvent.click(confirm);
    await waitFor(() => expect(a.verifyPhoneChange).toHaveBeenCalledWith('C1', { code: '123456' }));
    expect(await screen.findByText(/Your number is now \+20 \*\*\* 0002/)).toBeInTheDocument();
    expect(screen.getByText(/other devices were signed out/i)).toBeInTheDocument();
  });

  it('asks for the current-number code too when there is no second factor, and needs both before submitting', async () => {
    const a = fakeApi({
      startPhoneChange: async () => ({ ...started, current_code_required: true }),
      verifyPhoneChange: async () => ({ status: 'applied', sub: 'S1', phone_masked: '+20 *** 0002', other_sessions_revoked: true }),
    });
    renderApp(<PhonePage />, { api: a, path: '/account/phone' });
    await userEvent.type(await screen.findByLabelText('New mobile number'), '+201000000002');
    await userEvent.click(screen.getByRole('button', { name: 'Send codes' }));
    await userEvent.type(await screen.findByLabelText('Code sent to the new number'), '222222');
    expect(screen.getByRole('button', { name: 'Change my number' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Code sent to your current number'), '111111');
    await userEvent.click(screen.getByRole('button', { name: 'Change my number' }));
    await waitFor(() => expect(a.verifyPhoneChange).toHaveBeenCalledWith('C1', { code: '222222', current_code: '111111' }));
  });

  it('explains a taken number without saying whose, and points to Linked accounts', async () => {
    const a = fakeApi({ startPhoneChange: async () => { throw new ApiError(409, 'phone_unavailable', { next: 'account_linking' }); } });
    renderApp(<PhonePage />, { api: a, path: '/account/phone' });
    await userEvent.type(await screen.findByLabelText('New mobile number'), '+201000000003');
    await userEvent.click(screen.getByRole('button', { name: 'Send codes' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This number cannot be used for your account.');
    expect(screen.getByRole('link', { name: 'Open linked accounts' })).toHaveAttribute('href', '/account/linked');
  });

  it('shows the wrong-code reason, keeps the form, and can cancel back to the start', async () => {
    const a = fakeApi({
      startPhoneChange: async () => started,
      verifyPhoneChange: async () => { throw new ApiError(400, 'otp_wrong', { attempts_left: 4 }); },
      cancelPhoneChange: async () => undefined,
    });
    renderApp(<PhonePage />, { api: a, path: '/account/phone' });
    await userEvent.type(await screen.findByLabelText('New mobile number'), '+201000000002');
    await userEvent.click(screen.getByRole('button', { name: 'Send codes' }));
    await userEvent.type(await screen.findByLabelText('Code sent to the new number'), '000000');
    await userEvent.click(screen.getByRole('button', { name: 'Change my number' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That code is not correct.');
    expect(screen.getByLabelText('Code sent to the new number')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel the change' }));
    expect(await screen.findByLabelText('New mobile number')).toBeInTheDocument();
    expect(a.cancelPhoneChange).toHaveBeenCalledWith('C1');
  });

  it('refuses an invalid number before calling the API', async () => {
    const a = fakeApi({});
    renderApp(<PhonePage />, { api: a, path: '/account/phone' });
    await userEvent.type(await screen.findByLabelText('New mobile number'), '12ab');
    await userEvent.click(screen.getByRole('button', { name: 'Send codes' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(a.startPhoneChange).not.toHaveBeenCalled();
  });

  it('says so when the feature flag is off', async () => {
    renderApp(<PhonePage />, { api: fakeApi({ meta: async () => ({ ...META, phone_change: false }) }), path: '/account/phone' });
    expect(await screen.findByText('Changing the number is not available right now.')).toBeInTheDocument();
  });

  for (const lang of ['ar', 'fr', 'es'] as const) {
    it(`renders in ${lang} with the right direction and no axe violations`, async () => {
      const { container } = renderApp(<PhonePage />, { lang, path: '/account/phone' });
      await screen.findByRole('heading', { level: 1 });
      expect(container.querySelector('input[name="new-phone"]')).toHaveAttribute('dir', 'ltr'); // numbers are never mirrored
      if (lang === 'ar') expect(document.documentElement.getAttribute('dir')).toBe('rtl');
      expect(await a11yViolations(container)).toEqual([]);
    });
  }
});
