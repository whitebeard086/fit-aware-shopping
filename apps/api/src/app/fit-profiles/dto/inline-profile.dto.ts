import { CreateProfileDto } from './create-profile.dto';

/**
 * Anonymous inline profile for POST /v1/fit/evaluate (D-06). Mirrors FitProfile
 * minus the identity fields (id/userId); validation is identical to the saved
 * profile shape so the inline path accepts the same payloads. Plan 02-04 maps
 * this through FitProfilesService.toDomainProfile.
 */
export class InlineProfileDto extends CreateProfileDto {}
