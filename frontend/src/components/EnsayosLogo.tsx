import logo from '../assets/logo-ensayos-especiales.jpeg?inline';

export default function EnsayosLogo({ className }: { className: string }) {
  return (
    <img
      src={logo}
      alt=""
      width={1254}
      height={1254}
      className={'block shrink-0 border border-slate-200 bg-white object-contain ' + className}
    />
  );
}
