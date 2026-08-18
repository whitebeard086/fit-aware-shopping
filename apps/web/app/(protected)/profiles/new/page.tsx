'use client';

import { useRouter } from 'next/navigation';
import { Card, CardContent } from '@/components/ui/card';
import { ProfileForm } from '@/components/profile-form';

export default function NewProfilePage() {
  const router = useRouter();

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="mb-6 text-[20px] font-semibold">New Profile</h1>
      <Card>
        <CardContent className="p-6">
          <ProfileForm onSubmit={() => router.push('/profiles')} />
        </CardContent>
      </Card>
    </div>
  );
}
