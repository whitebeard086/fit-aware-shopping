import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { OptionalAuth } from '../auth/auth.guard';
import { ExtractionResultDto } from './dto/extraction-result.dto';
import { NormalizeDto } from './dto/normalize.dto';
import { ExtractionService } from './extraction.service';

/**
 * /v1/extraction/normalize (D-11/D-14). @OptionalAuth() — anonymous calls are
 * admitted (the extension evaluates before a user logs in), but a present
 * Bearer token is still verified (same convention as fit/evaluate).
 * @HttpCode(200): stateless read-only computation — nothing is created.
 */
@Controller('extraction')
export class ExtractionController {
  constructor(private readonly extractionService: ExtractionService) {}

  @Post('normalize')
  @OptionalAuth()
  @HttpCode(200)
  async normalize(@Body() dto: NormalizeDto): Promise<ExtractionResultDto> {
    return this.extractionService.normalize(dto);
  }
}
