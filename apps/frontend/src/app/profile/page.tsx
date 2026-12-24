import React, { Suspense } from "react";
import { ProfilePageView } from "@/features/profile/components/ProfilePageView";
import { LoadingState } from "@/components/ui/StateViews";

export default function ProfilePage() {
  return (
    <Suspense fallback={<LoadingState label="Loading your profile..." />}>
      <ProfilePageView />
    </Suspense>
  );
}
