export function DeveloperCredit({ className = '' }: { className?: string }) {
  return (
    <p className={`text-[11px] text-gray-400 dark:text-gray-500 text-center py-3 select-none ${className}`}>
      Developed by{' '}
      <a
        href="mailto:pixelpioneertechx@gmail.com"
        className="font-medium text-gray-500 dark:text-gray-400 hover:text-[#00AEEF] dark:hover:text-[#00AEEF] transition-colors"
      >
        Pixel Pioneer
      </a>
    </p>
  );
}
