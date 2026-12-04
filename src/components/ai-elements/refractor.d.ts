declare module "refractor/core" {
  type RefractorNode = Record<string, unknown>;
  const refractor: {
    register(language: unknown): void;
    registered(language: string): boolean;
    highlight(code: string, language: string): RefractorNode[];
  };
  export default refractor;
}
