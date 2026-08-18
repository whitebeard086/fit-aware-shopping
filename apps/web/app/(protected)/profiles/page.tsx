'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { createWebApiClient } from '@/lib/api-client';
import { ProfileCard } from '@/components/profile-card';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription } from '@/components/ui/alert';

const apiClient = createWebApiClient();

export default function ProfilesPage() {
  const {
    data: profiles,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['profiles'],
    queryFn: () => apiClient.listProfiles(),
  });

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-[20px] font-semibold">Fit Profiles</h1>
        <Link href="/profiles/new">
          <Button>New Profile</Button>
        </Link>
      </div>

      {isLoading && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[0, 1, 2].map((i) => (
            <Card key={i} className="bg-secondary">
              <CardContent className="p-4">
                <Skeleton className="mb-3 h-5 w-3/4" />
                <div className="flex gap-2">
                  <Skeleton className="h-6 w-16 rounded-full" />
                  <Skeleton className="h-6 w-20 rounded-full" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {isError && (
        <Alert variant="destructive">
          <AlertDescription>
            Something went wrong. Please check your connection and try again.
          </AlertDescription>
          <Button
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={() => refetch()}
          >
            Retry
          </Button>
        </Alert>
      )}

      {profiles && profiles.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-16 text-center">
          <h2 className="text-[20px] font-semibold">No fit profiles yet</h2>
          <p className="mt-2 max-w-sm text-sm text-muted-foreground">
            Create your first profile to start checking fit. Click &quot;New
            Profile&quot; to get started.
          </p>
          <Link href="/profiles/new" className="mt-4">
            <Button>New Profile</Button>
          </Link>
        </div>
      )}

      {profiles && profiles.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {profiles.map((profile) => (
            <ProfileCard key={profile.id} profile={profile} />
          ))}
        </div>
      )}
    </div>
  );
}
