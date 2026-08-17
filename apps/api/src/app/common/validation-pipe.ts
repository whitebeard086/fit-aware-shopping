import { UnprocessableEntityException, ValidationError, ValidationPipe } from '@nestjs/common';
import { ErrorCodes } from './errors/error-codes';

function collectValidationMessages(errors: ValidationError[]): string[] {
  const messages: string[] = [];
  for (const error of errors) {
    if (error.constraints) messages.push(...Object.values(error.constraints));
    if (error.children?.length) messages.push(...collectValidationMessages(error.children));
  }
  return messages;
}

/**
 * The app-wide ValidationPipe: whitelist + forbidNonWhitelisted + transform,
 * 422 status, and the structured VALIDATION_FAILED error body. Shared by main.ts
 * and the e2e specs so the tested surface matches production (parity invariant
 * established in plan 02-01).
 */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    errorHttpStatusCode: 422,
    exceptionFactory: (errors) =>
      new UnprocessableEntityException({
        code: ErrorCodes.VALIDATION_FAILED,
        message: collectValidationMessages(errors),
      }),
  });
}