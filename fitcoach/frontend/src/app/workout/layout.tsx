import { RequireAuth } from '@/components/RequireAuth';

export default function WorkoutLayout({ children }: { children: React.ReactNode }) {
  return <RequireAuth>{children}</RequireAuth>;
}
