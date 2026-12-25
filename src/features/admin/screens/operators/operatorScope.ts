// Normalized projections for the authenticated host adapter. No local operator store.
export type Feature = 'glowz' | 'gatherz';
export type Context = {
  operator: string;
  name: string;
  feature: Feature;
  actor: string;
  owner: 'business' | 'independent';
  workspace: string | null;
};
export type Selection = Pick<Context, 'feature' | 'operator'>;
export type Scope = { actor: string; feature: Feature; epoch: string; current: () => boolean };
const id = (v: unknown): v is string => typeof v === 'string' && !!v.trim() && v.trim() === v;
export const revision = (v: string) => typeof v==='string' && /^[1-9][0-9]{0,18}$/.test(v) && BigInt(v)<=BigInt('9223372036854775807');
export const select = ({feature,operator}: Context): Selection => ({feature,operator});
export function unique(values: string[]) {
  return values.every(id) && new Set(values).size === values.length;
}
export function validContext(scope: Scope, value: Context) {
  return !!value && id(scope.actor) && id(scope.epoch) && value.actor === scope.actor &&
    (value.feature === 'glowz' || value.feature === 'gatherz') && value.feature === scope.feature &&
    id(value.operator) && id(value.name) && (value.owner === 'business' ? id(value.workspace) :
      value.owner === 'independent' && value.workspace === null);
}
export function matches(scope: Scope, expected: Context, actual: Context) {
  return validContext(scope,actual) && expected.operator === actual.operator &&
    expected.owner === actual.owner && expected.workspace === actual.workspace;
}
export function denied(error: unknown) {
  return (error as {code?: string})?.code === '42501';
}
export function conflict(error: unknown) {
  return (error as {code?: string})?.code === 'PT409';
}
