import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export const API_BASE = '/api/v1';

type Query = Record<string, string | number | boolean | null | undefined>;

/** Thin promise-based wrapper over HttpClient for the Basma API. */
@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  get<T>(path: string, query?: Query): Promise<T> {
    return firstValueFrom(this.http.get<T>(API_BASE + path, { params: toParams(query) }));
  }

  post<T>(path: string, body: unknown = {}): Promise<T> {
    return firstValueFrom(this.http.post<T>(API_BASE + path, body));
  }

  patch<T>(path: string, body: unknown): Promise<T> {
    return firstValueFrom(this.http.patch<T>(API_BASE + path, body));
  }

  put<T>(path: string, body: unknown): Promise<T> {
    return firstValueFrom(this.http.put<T>(API_BASE + path, body));
  }

  delete<T = void>(path: string): Promise<T> {
    return firstValueFrom(this.http.delete<T>(API_BASE + path));
  }

  /** A printable HTML page (contract, HR letter). */
  text(path: string): Promise<string> {
    return firstValueFrom(this.http.get(API_BASE + path, { responseType: 'text' }));
  }

  /** Opens a file response (a PDF) in a new tab. */
  async open(path: string): Promise<void> {
    const blob = await firstValueFrom(this.http.get(API_BASE + path, { responseType: 'blob' }));
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  /** A file response as an object URL for <img>; the caller revokes it. */
  async objectUrl(path: string): Promise<string> {
    const blob = await firstValueFrom(this.http.get(API_BASE + path, { responseType: 'blob' }));
    return URL.createObjectURL(blob);
  }

  /** Downloads a file response and hands it to the browser. */
  async download(path: string, fallbackName: string): Promise<void> {
    const res = await firstValueFrom(this.http.get(API_BASE + path, { observe: 'response', responseType: 'blob' }));
    const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? fallbackName;
    const url = URL.createObjectURL(res.body!);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }
}

function toParams(query?: Query): HttpParams {
  let p = new HttpParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null && v !== '') p = p.set(k, String(v));
  return p;
}

/** A readable message from an API error. */
export function errorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    const m = (err.error as { message?: string | string[] } | null)?.message;
    if (Array.isArray(m)) return m.join(' · ');
    if (m) return m;
    if (err.status === 0) return 'Cannot reach the server.';
    return err.statusText || `Error ${err.status}`;
  }
  return (err as Error)?.message ?? String(err);
}
