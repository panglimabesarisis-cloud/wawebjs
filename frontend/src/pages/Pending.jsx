import { UserButton } from "@clerk/react";
import { Clock } from "lucide-react";
import { useMember } from "@/components/MemberProvider";

export default function Pending() {
  const member = useMember();
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-4">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-8 text-center" data-testid="pending-page">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700"><Clock /></div>
        <h1 className="mt-4 text-xl font-semibold">Menunggu persetujuan</h1>
        <p className="mt-2 text-sm text-slate-500">
          Akun <b>{member?.email}</b> sudah terdaftar, tetapi belum diberi akses. Minta master admin untuk menjadikan Anda agen.
        </p>
        <div className="mt-6 flex justify-center"><UserButton /></div>
      </div>
    </div>
  );
}
