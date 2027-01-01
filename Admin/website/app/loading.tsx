export default function Loading() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8F7F4]">
      <div className="nexora-card px-6 py-4 flex items-center gap-3">
        <div className="w-4 h-4 border-2 border-[#111111] border-t-[#1D5CE5] rounded-full animate-spin" />
        <span className="font-bold text-xs text-[#111111]">Loading NEXORA...</span>
      </div>
    </div>
  );
}
