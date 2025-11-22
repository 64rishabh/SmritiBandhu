import React from 'react';

interface BigButtonProps {
  onClick: () => void;
  label: string;
  icon?: React.ReactNode;
  primary?: boolean;
  fullWidth?: boolean;
  disabled?: boolean;
}

const BigButton: React.FC<BigButtonProps> = ({ onClick, label, icon, primary = false, fullWidth = false, disabled = false }) => {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`
        flex flex-col items-center justify-center
        p-6 rounded-2xl shadow-lg transition-transform active:scale-95
        ${fullWidth ? 'w-full' : 'min-w-[140px]'}
        ${primary ? 'bg-access-highlight text-black' : 'bg-slate-700 text-access-light'}
        ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
        border-2 ${primary ? 'border-amber-600' : 'border-slate-500'}
      `}
    >
      {icon && <div className="mb-3 text-4xl">{icon}</div>}
      <span className="text-xl font-bold text-center leading-tight">{label}</span>
    </button>
  );
};

export default BigButton;