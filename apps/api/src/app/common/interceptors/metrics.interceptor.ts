import { Injectable, NestInterceptor, ExecutionContext, CallHandler } from '@nestjs/common';
import { Observable, throwError } from 'rxjs';
import { tap, catchError } from 'rxjs/operators';
import { httpRequestsTotal, httpRequestDurationSeconds } from '@fit/extraction-core';

/**
 * HTTP request metrics interceptor (D-05 / Area D).
 *
 * Registered as APP_INTERCEPTOR in MetricsModule — increments
 * http_requests_total and observes http_request_duration_seconds for every
 * request. Scoped to apps/api (scope:app).
 */
@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();
    const start = Date.now();

    const record = () => {
      const duration = (Date.now() - start) / 1000;
      const route = (req.route?.path as string) ?? req.url ?? 'unknown';
      const method = (req.method as string) ?? 'unknown';
      const status = String(res.statusCode ?? 200);
      httpRequestsTotal.inc({ method, route, status });
      httpRequestDurationSeconds.observe({ method, route, status }, duration);
    };

    return next.handle().pipe(
      tap(record),
      catchError((err) => { record(); return throwError(() => err); }),
    );
  }
}
