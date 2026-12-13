import { describe, it, expect } from 'vitest';
import { extractClientIp } from './client-ip';

describe('extractClientIp', () => {
  it('X-Forwarded-For 取最左侧真实客户端 IP', () => {
    const headers = new Headers({ 'x-forwarded-for': '203.0.113.9, 10.0.0.1, 10.0.0.2' });
    expect(extractClientIp(headers)).toBe('203.0.113.9');
  });

  it('单个 X-Forwarded-For 值', () => {
    const headers = new Headers({ 'x-forwarded-for': '198.51.100.4' });
    expect(extractClientIp(headers)).toBe('198.51.100.4');
  });

  it('无 X-Forwarded-For 时退回 X-Real-IP', () => {
    const headers = new Headers({ 'x-real-ip': '192.0.2.7' });
    expect(extractClientIp(headers)).toBe('192.0.2.7');
  });

  it('X-Forwarded-For 优先于 X-Real-IP', () => {
    const headers = new Headers({
      'x-forwarded-for': '203.0.113.1',
      'x-real-ip': '192.0.2.7',
    });
    expect(extractClientIp(headers)).toBe('203.0.113.1');
  });

  it('转发头有空白段时 trim 后返回', () => {
    const headers = new Headers({ 'x-forwarded-for': '  203.0.113.5  , 10.0.0.1' });
    expect(extractClientIp(headers)).toBe('203.0.113.5');
  });

  it('无任何 IP 头时返回 null', () => {
    expect(extractClientIp(new Headers())).toBeNull();
  });

  it('转发头仅为逗号/空白时返回 null', () => {
    const headers = new Headers({ 'x-forwarded-for': '  ,  ' });
    expect(extractClientIp(headers)).toBeNull();
  });
});
