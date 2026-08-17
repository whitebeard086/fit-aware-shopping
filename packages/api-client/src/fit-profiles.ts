/**
 * Fit profile CRUD endpoint methods for the API client.
 *
 * Maps to FitProfilesController routes (all require JWT):
 * - GET /v1/fit-profiles → FitProfile[]
 * - POST /v1/fit-profiles → FitProfile
 * - GET /v1/fit-profiles/:id → FitProfile
 * - PATCH /v1/fit-profiles/:id → FitProfile
 * - DELETE /v1/fit-profiles/:id → FitProfile (returns deleted row, not void)
 */
import type { FitProfile } from '@fit/types';

type RequestFn = <T>(path: string, init?: RequestInit) => Promise<T>;

export function createFitProfileEndpoints(request: RequestFn) {
  return {
    listProfiles(): Promise<FitProfile[]> {
      return request<FitProfile[]>('/v1/fit-profiles');
    },

    getProfile(id: string): Promise<FitProfile> {
      return request<FitProfile>(`/v1/fit-profiles/${id}`);
    },

    createProfile(
      data: Omit<FitProfile, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
    ): Promise<FitProfile> {
      return request<FitProfile>('/v1/fit-profiles', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    },

    updateProfile(id: string, data: Partial<FitProfile>): Promise<FitProfile> {
      return request<FitProfile>(`/v1/fit-profiles/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      });
    },

    /**
     * Deletes a fit profile. The API returns 200 with the deleted FitProfile
     * (not void) — verified at fit-profiles.controller.ts lines 53-58.
     */
    deleteProfile(id: string): Promise<FitProfile> {
      return request<FitProfile>(`/v1/fit-profiles/${id}`, {
        method: 'DELETE',
      });
    },
  };
}
