/**
 * Profile selector component for the extension side panel.
 *
 * Fetches the user's saved profiles via listProfiles() and renders
 * a <select> dropdown. Includes a "New Profile" option at the bottom
 * that toggles the ProfileForm into create mode.
 *
 * When a profile is selected, emits the selected fitProfileId to the parent.
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { FitProfile } from '@fit/types';

interface ProfileSelectorProps {
  /** API client for listProfiles call. */
  apiClient: ReturnType<typeof import('@fit/api-client').createApiClient>;
  /** Called when a profile is selected (fitProfileId) or "New Profile" is chosen (null). */
  onSelect: (fitProfileId: string | null) => void;
  /** Called when "New Profile" or "Edit profiles" is clicked. */
  onEditProfiles: () => void;
  /** The currently selected fitProfileId, if any. */
  selectedId: string | null;
}

export default function ProfileSelector({
  apiClient,
  onSelect,
  onEditProfiles,
  selectedId,
}: ProfileSelectorProps) {
  const [showNewProfile, setShowNewProfile] = useState(false);

  const {
    data: profiles,
    isLoading,
    isError,
  } = useQuery<FitProfile[]>({
    queryKey: ['fitProfiles'],
    queryFn: () => apiClient.listProfiles(),
  });

  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const value = e.target.value;
    if (value === '__new__') {
      setShowNewProfile(true);
      onSelect(null);
      onEditProfiles();
    } else if (value === '') {
      onSelect(null);
    } else {
      onSelect(value);
    }
  };

  if (isLoading) {
    return (
      <div style={{ fontSize: '14px', color: '#6b7280', padding: '8px 0' }}>
        Loading profiles&hellip;
      </div>
    );
  }

  if (isError) {
    return (
      <div style={{ fontSize: '14px', color: '#991b1b', padding: '8px 0' }}>
        Could not load profiles. Please try again.
      </div>
    );
  }

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '4px',
        }}
      >
        <label
          htmlFor="profile-select"
          style={{ fontSize: '12px', fontWeight: 500, color: '#374151' }}
        >
          Use saved profile
        </label>
        <button
          type="button"
          onClick={onEditProfiles}
          style={{
            fontSize: '12px',
            color: '#2563eb',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            padding: 0,
          }}
        >
          Edit profiles
        </button>
      </div>

      <select
        id="profile-select"
        value={selectedId ?? ''}
        onChange={handleChange}
        style={{
          width: '100%',
          padding: '8px 12px',
          fontSize: '14px',
          border: '1px solid #d1d5db',
          borderRadius: '6px',
          backgroundColor: '#ffffff',
          boxSizing: 'border-box',
        }}
      >
        <option value="">
          {profiles && profiles.length > 0 ? 'Select a profile\u2026' : 'No profiles yet'}
        </option>
        {profiles?.map((profile) => (
          <option key={profile.id} value={profile.id}>
            {profile.name} ({profile.garmentCategory} / {profile.preferredFit})
          </option>
        ))}
        <option value="__new__">+ New Profile</option>
      </select>
    </div>
  );
}
