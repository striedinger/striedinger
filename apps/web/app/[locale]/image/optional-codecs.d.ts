declare module "gifsicle-wasm-browser" {
  interface GifsicleOutput extends Blob {
    name: string;
  }

  const gifsicle: {
    run<
      OptionsType extends {
        command: string[];
        input: Array<{ file: Blob; name: string }>;
      },
    >(
      options: Readonly<OptionsType>,
    ): Promise<GifsicleOutput[]>;
  };

  export default gifsicle;
}
