export function VortexBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-black"
    >
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 25%, rgba(245, 158, 11, 0.10), transparent 55%), radial-gradient(circle at 80% 80%, rgba(16, 185, 129, 0.07), transparent 45%)",
        }}
      />
      <svg
        className="h-full w-full opacity-[0.07]"
        viewBox="0 0 1600 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <g stroke="#ffffff" strokeWidth="1">
          <ellipse cx="800" cy="450" rx="560" ry="300" strokeOpacity="0.4" />
          <ellipse cx="800" cy="450" rx="420" ry="220" strokeOpacity="0.5" />
          <ellipse cx="800" cy="450" rx="280" ry="145" strokeOpacity="0.6" />
          <ellipse cx="800" cy="450" rx="150" ry="78" strokeOpacity="0.7" />
        </g>
      </svg>
    </div>
  );
}
