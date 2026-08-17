import { IsNotEmpty, IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';

/**
 * Product metadata for POST /v1/fit/evaluate — mirrors @fit/types Product's
 * id/marketplace/url/title fields (OQ3: productId is client-supplied-or-derived;
 * title defaults to '' when absent — DATA_MODEL Product.title is required).
 *
 * url uses @IsUrl({ require_tld: false }): protocol+host validation that also
 * accepts localhost/development hosts (pinned in the plan summary — the plan
 * allowed a manual http(s) prefix check if @IsUrl proved too strict).
 */
export class ProductMetaDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  productId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  marketplace!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  @IsUrl({ require_tld: false })
  url!: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  title?: string;
}
