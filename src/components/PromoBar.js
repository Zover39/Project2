import { Plane } from 'lucide-react';

export default function PromoBar() {
  return (
    <div className="flex min-h-9 items-center justify-center gap-2 bg-gradient-to-r from-indigo-900 via-indigo-800 to-indigo-900 px-3 py-1.5 text-center text-[10px] font-bold tracking-wide text-white sm:gap-2.5 sm:px-4 sm:text-xs">
      <Plane className="h-3.5 w-3.5 shrink-0 text-amber-300 sm:h-4 sm:w-4" />
      <span className="sm:hidden">Туры из Астаны <span className="mx-1 text-amber-300">·</span> Kaspi 0–0–12</span>
      <span className="hidden sm:inline">Прямые рейсы из Астаны (NQZ) в 7+ стран <span className="mx-1.5 text-amber-300">·</span> Рассрочка Kaspi Red 0–0–12</span>
    </div>
  );
}
