type ScreenHeaderProps = {
  heading: string;
  description: string;
};

export function ScreenHeader({ heading, description }: ScreenHeaderProps) {
  return (
    <header>
      <h1 className="text-xl font-semibold">{heading}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
    </header>
  );
}
