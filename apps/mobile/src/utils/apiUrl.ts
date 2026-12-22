import { Platform } from 'react-native';
import { API_BASE_URL } from '@repo/shared-hooks';

const PRIVATE_LAN_IPV4_RE =
  /^(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/;
const EPHEMERAL_TUNNEL_RE =
  /\.(trycloudflare\.com|ngrok-free\.app|ngrok\.io|loca\.lt)$/i;

export function resolveMobileApiBaseUrl(): string {
  const rawUrl = (
    (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_API_URL) ||
    API_BASE_URL ||
    'http://10.0.2.2:3000/api/v1'
  )
    .trim()
    .replace(/\/+$/, '');

  if ((Platform.OS === 'web' || Platform.OS === 'ios') && rawUrl.includes('10.0.2.2')) {
    return rawUrl.replace(/\/\/10\.0\.2\.2/, '//localhost');
  }

  return rawUrl;
}

export function resolveMobileOAuthBaseUrl(): string {
  const explicitOAuthUrl =
    typeof process !== 'undefined'
      ? process.env?.EXPO_PUBLIC_OAUTH_URL?.trim().replace(/\/+$/, '')
      : '';
  if (explicitOAuthUrl) {
    return explicitOAuthUrl;
  }

  const apiUrl = resolveMobileApiBaseUrl();
  try {
    const parsed = new URL(apiUrl);
    const host = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname.replace(/\/+$/, '');

    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '10.0.2.2' ||
      PRIVATE_LAN_IPV4_RE.test(host)
    ) {
      return `http://localhost:${parsed.port || '3000'}${pathname}`;
    }

    if (EPHEMERAL_TUNNEL_RE.test(host)) {
      return `http://localhost:3000${pathname}`;
    }
  } catch {
    if (/^https?:\/\/(10\.0\.2\.2|127\.0\.0\.1)(:\d+)?(\/|$)/.test(apiUrl)) {
      return apiUrl.replace(/^(https?:\/\/)(10\.0\.2\.2|127\.0\.0\.1)/, '$1localhost');
    }
  }

  return apiUrl;
}
