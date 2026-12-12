import { describe, it, expect } from 'vitest';
import { planAssignSeat, planStripSeatRoles, seatByEmail, SEAT_CATALOG } from '../src/control-center-seats.js';

describe('Control Center seats (pure)', () => {
  it('catalog covers founder tops and department convention', () => {
    expect(seatByEmail('shall@kiorly.com')?.roles).toEqual(['platform_owner', 'super_admin']);
    expect(seatByEmail('admin.marketplace@kiorly.com')?.roles).toEqual(['marketplace_super_admin']);
    expect(seatByEmail('admin.ops@kiorly.com')?.roles).toEqual(['ops_admin']);
    expect(seatByEmail('admin.business.ops@kiorly.com')?.roles).toEqual(['kiorly_ops']);
    expect(SEAT_CATALOG.length).toBeGreaterThanOrEqual(20);
  });

  it('strip leaves patient when no other roles remain', () => {
    expect(planStripSeatRoles(['ops_admin'], ['ops_admin'])).toEqual(['patient']);
    expect(planStripSeatRoles(['ops_admin', 'finance'], ['ops_admin'])).toEqual(['finance']);
  });

  it('assign refuses marketplace + business mix without break-glass', () => {
    const bad = planAssignSeat(['marketplace_super_admin'], ['kiorly_ops']);
    expect(bad).toHaveProperty('conflicting');
    const ok = planAssignSeat(['patient'], ['ops_admin']);
    expect(ok).toEqual({ roles: ['ops_admin'] });
    const glass = planAssignSeat(['platform_owner', 'super_admin'], ['kiorly_admin']);
    expect(glass).toEqual({ roles: ['platform_owner', 'super_admin', 'kiorly_admin'] });
  });
});
