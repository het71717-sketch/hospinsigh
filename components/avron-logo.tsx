import React from 'react';
import Image from 'next/image';

interface AvronLogoProps {
  variant?: 'full' | 'icon' | 'wordmark';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  darkBg?: boolean;
  className?: string;
}

const fullSizes = { sm: 150, md: 190, lg: 240, xl: 300 } as const;
const iconSizes = { sm: 32, md: 44, lg: 60, xl: 80 } as const;

export function AvronLogo({ variant = 'full', size = 'md', className = '' }: AvronLogoProps) {
  if (variant === 'icon') {
    return <Image src="/branding/Avron_Insights_Medical_Logo.png" alt="Avron Insights logo" width={iconSizes[size]} height={iconSizes[size]} className={`object-contain ${className}`} priority />;
  }

  if (variant === 'wordmark') {
    return <Image src="/branding/Avron_Insights_Healthcare_Tech_Logo.png" alt="Avron Insights logo" width={fullSizes[size]} height={Math.round(fullSizes[size] / 3.2)} className={`object-contain ${className}`} priority />;
  }

  return <Image src="/branding/Avron_Insights_Healthcare_Tech_Logo.png" alt="Avron Insights logo" width={fullSizes[size]} height={Math.round(fullSizes[size] / 3.2)} className={`object-contain ${className}`} priority />;
}
