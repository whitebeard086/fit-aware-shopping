'use client';

import type { FitProfile } from '@fit/types';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useRouter } from 'next/navigation';

const garmentCategoryLabels: Record<string, string> = {
  top: 'Top',
  bottom: 'Bottom',
};

const preferredFitLabels: Record<string, string> = {
  slim: 'Slim',
  regular: 'Regular',
  relaxed: 'Relaxed',
  oversized: 'Oversized',
};

export function ProfileCard({ profile }: { profile: FitProfile }) {
  const router = useRouter();

  return (
    <Card
      className="cursor-pointer bg-secondary transition-colors hover:bg-secondary/80"
      onClick={() => router.push(`/profiles/${profile.id}/edit`)}
    >
      <CardContent className="p-4">
        <h3 className="truncate text-base font-semibold text-foreground">
          {profile.name}
        </h3>
        <div className="mt-2 flex flex-wrap gap-2">
          <Badge variant="secondary">
            {garmentCategoryLabels[profile.garmentCategory] ??
              profile.garmentCategory}
          </Badge>
          <Badge variant="outline">
            {preferredFitLabels[profile.preferredFit] ?? profile.preferredFit}
          </Badge>
        </div>
      </CardContent>
    </Card>
  );
}
