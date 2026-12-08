export type ValidatedPlan = {
  pageName: string; pagePrefix: string;
  fragments: Array<{
    position: number; sectionId: string; name: string; key: string; purpose: string;
    content: { heading: string|null; subheading: string|null; paragraphs: string[]; items: Array<string|Record<string,unknown>>; callToAction: null|{label:string;url:string|null} };
    styleIntent: {presentation:string;alignment:string;background:string;spacing:string};
  }>;
};
export type Fragment = ValidatedPlan['fragments'][number];
