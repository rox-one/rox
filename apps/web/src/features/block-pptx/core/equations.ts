/**
 * Equations (Insert ▸ Equation and the Equation tab): PowerPoint's built-in
 * equations, the Structures and Symbols galleries as linear-format (LaTeX)
 * snippets, template insertion into the linear text, and finding the
 * equation under a point or selection of laid-out text.
 */

import { type TranslationKey, t } from '@app/lib/i18n';
import type {
  CellRef,
  EquationLayout,
  TextLayoutInfo,
  TextPos,
} from '@core/pptx-engine/types';
import { comparePos } from './caret';
import { applyAffine, invertAffine, type Point } from './geometry';

/** The character an equation stands as in paragraph text. */
export const OBJECT_CHAR = '￼';

/** An equation on a slide. */
export interface EquationRef {
  slide: number;
  shape: number;
  cell?: CellRef;
  paragraph: number;
  /** Character index in the paragraph. */
  index: number;
}

/** The equation selected on the slide, as laid out. */
export interface SelectedEquation extends EquationRef {
  latex: string;
  display: boolean;
}

/**
 * Where a new equation goes: into text at a position (replacing the text up
 * to `end`, when some was selected), or into a new text box.
 */
export type InsertionPoint =
  | {
      kind: 'text';
      slide: number;
      shape: number;
      cell?: CellRef;
      at: TextPos;
      end?: TextPos;
    }
  | { kind: 'box'; slide: number };

/** A new equation about to be written: where, its first text, and its kind. */
export interface NewEquation {
  where: InsertionPoint;
  text: string;
  display: boolean;
}

/** What equations need of the text being edited. */
export interface TextEditing {
  shape: number;
  cell?: CellRef;
  layout: TextLayoutInfo | null;
  selection: { anchor: TextPos; focus: TextPos };
}

/** An equation from the Equation button's list. */
export interface BuiltInEquation {
  id: string;
  name: string;
  latex: string;
}

/** PowerPoint's built-in equations (Insert ▸ Equation ▾). */
export const BUILT_IN_EQUATIONS: BuiltInEquation[] = [
  {
    id: 'area-of-circle',
    get name() {
      return t('presentationEditor.areaOfCircle');
    },
    latex: 'A=\\pi r^2',
  },
  {
    id: 'binomial-theorem',
    get name() {
      return t('presentationEditor.binomialTheorem');
    },
    latex: '(x+a)^n=\\sum_{k=0}^n\\binom{n}{k}x^k a^{n-k}',
  },
  {
    id: 'expansion-of-a-sum',
    get name() {
      return t('presentationEditor.expansionOfASum');
    },
    latex: '(1+x)^n=1+\\frac{nx}{1!}+\\frac{n(n-1)x^2}{2!}+\\cdots',
  },
  {
    id: 'fourier-series',
    get name() {
      return t('presentationEditor.fourierSeries');
    },
    latex:
      'f(x)=a_0+\\sum_{n=1}^\\infty\\left(a_n\\cos\\frac{n\\pi x}{L}+b_n\\sin\\frac{n\\pi x}{L}\\right)',
  },
  {
    id: 'pythagorean-theorem',
    get name() {
      return t('presentationEditor.pythagoreanTheorem');
    },
    latex: 'a^2+b^2=c^2',
  },
  {
    id: 'quadratic-formula',
    get name() {
      return t('presentationEditor.quadraticFormula');
    },
    latex: 'x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}',
  },
  {
    id: 'taylor-expansion',
    get name() {
      return t('presentationEditor.taylorExpansion');
    },
    latex:
      'e^x=1+\\frac{x}{1!}+\\frac{x^2}{2!}+\\frac{x^3}{3!}+\\cdots,\\quad -\\infty<x<\\infty',
  },
  {
    id: 'trig-identity-1',
    get name() {
      return t('presentationEditor.trigIdentity1');
    },
    latex:
      '\\sin\\alpha\\pm\\sin\\beta=2\\sin\\frac{1}{2}(\\alpha\\pm\\beta)\\cos\\frac{1}{2}(\\alpha\\mp\\beta)',
  },
  {
    id: 'trig-identity-2',
    get name() {
      return t('presentationEditor.trigIdentity2');
    },
    latex:
      '\\cos\\alpha+\\cos\\beta=2\\cos\\frac{1}{2}(\\alpha+\\beta)\\cos\\frac{1}{2}(\\alpha-\\beta)',
  },
];

/** A structure template: `{}` marks the empty slots. */
export interface StructureItem {
  label: string;
  latex: string;
}

export interface StructureGallery {
  id: string;
  label: string;
  items: StructureItem[];
}

const item = (label: TranslationKey, latex: string): StructureItem => ({
  get label() {
    return t(label);
  },
  latex,
});

/** The Equation tab's Structures galleries, in PowerPoint's order. */
export const STRUCTURES: StructureGallery[] = [
  {
    id: 'fraction',
    get label() {
      return t('presentationEditor.fraction');
    },
    items: [
      item('presentationEditor.stackedFraction', '\\frac{}{}'),
      item('presentationEditor.skewedFraction', '\\sfrac{}{}'),
      item('presentationEditor.linearFraction', '\\lfrac{}{}'),
      item('presentationEditor.fractionWithNoBar', '\\genfrac{}{}{0pt}{}{}{}'),
      item('presentationEditor.differential', '\\frac{dy}{dx}'),
      item(
        'presentationEditor.deltaYOverDeltaX',
        '\\frac{\\Delta y}{\\Delta x}'
      ),
      item(
        'presentationEditor.partialDifferential',
        '\\frac{\\partial y}{\\partial x}'
      ),
      item('presentationEditor.piOver2', '\\frac{\\pi}{2}'),
    ],
  },
  {
    id: 'script',
    get label() {
      return t('presentationEditor.script');
    },
    items: [
      item('presentationEditor.superscriptIndex', '{}^{}'),
      item('presentationEditor.subscriptIndex', '{}_{}'),
      item('presentationEditor.subscriptSuperscript', '{}_{}^{}'),
      item('presentationEditor.leftSubscriptSuperscript', '{}_{}^{}{}'),
      item('presentationEditor.xSubscriptYSquared', 'x_{y^2}'),
      item('presentationEditor.eToTheMinusIOmegaT', 'e^{-i\\omega t}'),
      item('presentationEditor.xSquared', 'x^2'),
      item('presentationEditor.yLeftSubSuperscript', '{}_{1}^{n}Y'),
    ],
  },
  {
    id: 'radical',
    get label() {
      return t('presentationEditor.radical');
    },
    items: [
      item('presentationEditor.squareRoot', '\\sqrt{}'),
      item('presentationEditor.radicalWithDegree', '\\sqrt[]{}'),
      item('presentationEditor.squareRootWithDegree', '\\sqrt[2]{}'),
      item('presentationEditor.cubeRoot', '\\sqrt[3]{}'),
      item(
        'presentationEditor.quadraticRoot',
        '\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}'
      ),
      item('presentationEditor.hypotenuse', '\\sqrt{a^2+b^2}'),
    ],
  },
  {
    id: 'integral',
    get label() {
      return t('presentationEditor.integral');
    },
    items: [
      item('presentationEditor.integral', '\\int{}'),
      item('presentationEditor.integralWithLimits', '\\int_{}^{}{}'),
      item(
        'presentationEditor.integralWithStackedLimits',
        '\\int\\limits_{}^{}{}'
      ),
      item('presentationEditor.doubleIntegral', '\\iint{}'),
      item('presentationEditor.doubleIntegralWithLimits', '\\iint_{}^{}{}'),
      item('presentationEditor.tripleIntegral', '\\iiint{}'),
      item('presentationEditor.contourIntegral', '\\oint{}'),
      item('presentationEditor.contourIntegralWithLimits', '\\oint_{}^{}{}'),
      item('presentationEditor.surfaceIntegral', '\\oiint{}'),
      item('presentationEditor.volumeIntegral', '\\oiiint{}'),
      item('presentationEditor.differentialX', 'dx'),
      item('presentationEditor.differentialTheta', 'd\\theta'),
    ],
  },
  {
    id: 'large-operator',
    get label() {
      return t('presentationEditor.largeOperator');
    },
    items: [
      item('presentationEditor.summation', '\\sum{}'),
      item('presentationEditor.summationWithLimits', '\\sum_{}^{}{}'),
      item('presentationEditor.summationWithLowerLimit', '\\sum_{}{}'),
      item(
        'presentationEditor.summationWithSideLimits',
        '\\sum\\nolimits_{}^{}{}'
      ),
      item('presentationEditor.product', '\\prod{}'),
      item('presentationEditor.productWithLimits', '\\prod_{}^{}{}'),
      item('presentationEditor.coProductWithLimits', '\\coprod_{}^{}{}'),
      item('presentationEditor.unionWithLimits', '\\bigcup_{}^{}{}'),
      item('presentationEditor.intersectionWithLimits', '\\bigcap_{}^{}{}'),
      item('presentationEditor.logicalOr', '\\bigvee_{}^{}{}'),
      item('presentationEditor.logicalAnd', '\\bigwedge_{}^{}{}'),
      item(
        'presentationEditor.summationOverKOfNChooseK',
        '\\sum_{k}\\binom{n}{k}'
      ),
      item('presentationEditor.summationFromIEqual0ToN', '\\sum_{i=0}^{n}{}'),
      item('presentationEditor.productExample', '\\prod_{k=1}^{n}A_k'),
    ],
  },
  {
    id: 'bracket',
    get label() {
      return t('presentationEditor.bracket');
    },
    items: [
      item('presentationEditor.parentheses', '\\left({}\\right)'),
      item('presentationEditor.brackets', '\\left[{}\\right]'),
      item('presentationEditor.braces', '\\left\\{{}\\right\\}'),
      item(
        'presentationEditor.angleBrackets',
        '\\left\\langle{}\\right\\rangle'
      ),
      item('presentationEditor.floor', '\\left\\lfloor{}\\right\\rfloor'),
      item('presentationEditor.ceiling', '\\left\\lceil{}\\right\\rceil'),
      item('presentationEditor.singleBars', '\\left|{}\\right|'),
      item('presentationEditor.doubleBars', '\\left\\|{}\\right\\|'),
      item(
        'presentationEditor.parenthesesWithSeparator',
        '\\left({}\\middle|{}\\right)'
      ),
      item('presentationEditor.singleBrace', '\\left\\{{}\\right.'),
      item('presentationEditor.cases', '\\begin{cases}{}\\\\{}\\end{cases}'),
      item(
        'presentationEditor.casesExample',
        'f(x)=\\begin{cases}-x, & x<0 \\\\ x, & x\\ge0\\end{cases}'
      ),
      item('presentationEditor.binomialCoefficient', '\\binom{n}{k}'),
    ],
  },
  {
    id: 'function',
    get label() {
      return t('presentationEditor.function');
    },
    items: [
      item('presentationEditor.sineFunction', '\\sin{}'),
      item('presentationEditor.cosineFunction', '\\cos{}'),
      item('presentationEditor.tangentFunction', '\\tan{}'),
      item('presentationEditor.cosecantFunction', '\\csc{}'),
      item('presentationEditor.secantFunction', '\\sec{}'),
      item('presentationEditor.cotangentFunction', '\\cot{}'),
      item('presentationEditor.inverseSineFunction', '\\sin^{-1}{}'),
      item('presentationEditor.hyperbolicSineFunction', '\\sinh{}'),
      item('presentationEditor.hyperbolicCosineFunction', '\\cosh{}'),
      item('presentationEditor.hyperbolicTangentFunction', '\\tanh{}'),
      item('presentationEditor.sineTheta', '\\sin\\theta'),
      item('presentationEditor.sine2x', '\\sin 2x'),
      item(
        'presentationEditor.tangentFormula',
        '\\tan\\theta=\\frac{\\sin\\theta}{\\cos\\theta}'
      ),
    ],
  },
  {
    id: 'accent',
    get label() {
      return t('presentationEditor.accentMark');
    },
    items: [
      item('presentationEditor.accentDot', '\\dot{}'),
      item('presentationEditor.doubleDot', '\\ddot{}'),
      item('presentationEditor.tripleDot', '\\dddot{}'),
      item('presentationEditor.hat', '\\hat{}'),
      item('presentationEditor.accentCheck', '\\check{}'),
      item('presentationEditor.acute', '\\acute{}'),
      item('presentationEditor.grave', '\\grave{}'),
      item('presentationEditor.breve', '\\breve{}'),
      item('presentationEditor.tilde', '\\tilde{}'),
      item('presentationEditor.accentBar', '\\bar{}'),
      item('presentationEditor.rightwardsArrowAbove', '\\vec{}'),
      item('presentationEditor.leftwardsArrowAbove', '\\overleftarrow{}'),
      item('presentationEditor.leftRightArrowAbove', '\\overleftrightarrow{}'),
      item('presentationEditor.overbar', '\\overline{}'),
      item('presentationEditor.underbar', '\\underline{}'),
      item('presentationEditor.overbrace', '\\overbrace{}'),
      item('presentationEditor.underbrace', '\\underbrace{}'),
      item('presentationEditor.boxedFormula', '\\boxed{}'),
      item('presentationEditor.overbarAb', '\\overline{AB}'),
    ],
  },
  {
    id: 'limit-and-log',
    get label() {
      return t('presentationEditor.limitAndLog');
    },
    items: [
      item('presentationEditor.logarithmWithBase', '\\log_{}{}'),
      item('presentationEditor.logarithm', '\\log{}'),
      item('presentationEditor.limit', '\\lim_{}{}'),
      item('presentationEditor.minimum', '\\min_{}{}'),
      item('presentationEditor.maximum', '\\max_{}{}'),
      item('presentationEditor.naturalLogarithm', '\\ln{}'),
      item(
        'presentationEditor.limitExample',
        '\\lim_{n\\to\\infty}\\left(1+\\frac{1}{n}\\right)^n'
      ),
      item(
        'presentationEditor.maximumExample',
        '\\max_{0\\le x\\le1}xe^{-x^2}'
      ),
    ],
  },
  {
    id: 'operator',
    get label() {
      return t('presentationEditor.operator');
    },
    items: [
      item('presentationEditor.colonEqual', ':='),
      item('presentationEditor.equalEqual', '=='),
      item('presentationEditor.plusEqual', '+='),
      item('presentationEditor.minusEqual', '-='),
      item('presentationEditor.equalByDefinition', '\\overset{def}{=}'),
      item('presentationEditor.deltaEqualTo', '\\overset{\\Delta}{=}'),
      item('presentationEditor.measuredBy', '\\overset{m}{=}'),
      item(
        'presentationEditor.rightArrowBelow',
        '\\underset{}{\\longrightarrow}'
      ),
      item(
        'presentationEditor.rightArrowAbove',
        '\\overset{}{\\longrightarrow}'
      ),
      item(
        'presentationEditor.leftArrowBelow',
        '\\underset{}{\\longleftarrow}'
      ),
      item(
        'presentationEditor.doubleRightArrowAbove',
        '\\overset{}{\\Longrightarrow}'
      ),
      item('presentationEditor.underbraceWithLimit', '\\underbrace{}_{}'),
      item('presentationEditor.overbraceWithLimit', '\\overbrace{}^{}'),
    ],
  },
  {
    id: 'matrix',
    get label() {
      return t('presentationEditor.matrix');
    },
    items: [
      item(
        'presentationEditor.n1x2EmptyMatrix',
        '\\begin{matrix}{} & {}\\end{matrix}'
      ),
      item(
        'presentationEditor.n2x1EmptyMatrix',
        '\\begin{matrix}{} \\\\ {}\\end{matrix}'
      ),
      item(
        'presentationEditor.n1x3EmptyMatrix',
        '\\begin{matrix}{} & {} & {}\\end{matrix}'
      ),
      item(
        'presentationEditor.n3x1EmptyMatrix',
        '\\begin{matrix}{} \\\\ {} \\\\ {}\\end{matrix}'
      ),
      item(
        'presentationEditor.n2x2EmptyMatrix',
        '\\begin{matrix}{} & {} \\\\ {} & {}\\end{matrix}'
      ),
      item(
        'presentationEditor.n2x3EmptyMatrix',
        '\\begin{matrix}{} & {} & {} \\\\ {} & {} & {}\\end{matrix}'
      ),
      item(
        'presentationEditor.n3x3EmptyMatrix',
        '\\begin{matrix}{} & {} & {} \\\\ {} & {} & {} \\\\ {} & {} & {}\\end{matrix}'
      ),
      item('presentationEditor.midlineDots', '\\cdots'),
      item('presentationEditor.baselineDots', '\\ldots'),
      item('presentationEditor.verticalDots', '\\vdots'),
      item('presentationEditor.diagonalDots', '\\ddots'),
      item(
        'presentationEditor.n2x2IdentityMatrix',
        '\\begin{pmatrix}1 & 0 \\\\ 0 & 1\\end{pmatrix}'
      ),
      item(
        'presentationEditor.n2x2MatrixWithBrackets',
        '\\begin{bmatrix}{} & {} \\\\ {} & {}\\end{bmatrix}'
      ),
      item(
        'presentationEditor.n2x2Determinant',
        '\\begin{vmatrix}{} & {} \\\\ {} & {}\\end{vmatrix}'
      ),
    ],
  },
];

/** A symbol of the Symbols gallery and what it inserts. */
export interface EquationSymbol {
  char: string;
  /** The LaTeX command, when the symbol has one. */
  command?: string;
}

export interface SymbolGroup {
  id: string;
  label: string;
  symbols: EquationSymbol[];
}

const sym = (char: string, command?: string): EquationSymbol =>
  command ? { char, command } : { char };

/** The Symbols gallery's groups, as in PowerPoint's Equation tab. */
const GROUPS: SymbolGroup[] = [
  {
    id: 'basic-math',
    get label() {
      return t('presentationEditor.basicMath');
    },
    symbols: [
      sym('±', 'pm'),
      sym('∞', 'infty'),
      sym('='),
      sym('≠', 'ne'),
      sym('~', 'sim'),
      sym('×', 'times'),
      sym('÷', 'div'),
      sym('!'),
      sym('∝', 'propto'),
      sym('<'),
      sym('≪', 'll'),
      sym('>'),
      sym('≫', 'gg'),
      sym('≤', 'le'),
      sym('≥', 'ge'),
      sym('∓', 'mp'),
      sym('≅', 'cong'),
      sym('≈', 'approx'),
      sym('≡', 'equiv'),
      sym('∀', 'forall'),
      sym('∁', 'complement'),
      sym('∂', 'partial'),
      sym('√', 'surd'),
      sym('∪', 'cup'),
      sym('∩', 'cap'),
      sym('∅', 'emptyset'),
      sym('%', '%'),
      sym('°', 'degree'),
      sym('∆', 'Delta'),
      sym('∇', 'nabla'),
      sym('∃', 'exists'),
      sym('∄', 'nexists'),
      sym('∈', 'in'),
      sym('∋', 'ni'),
      sym('←', 'leftarrow'),
      sym('↑', 'uparrow'),
      sym('→', 'rightarrow'),
      sym('↓', 'downarrow'),
      sym('↔', 'leftrightarrow'),
      sym('∴', 'therefore'),
      sym('+'),
      sym('−', '-'),
      sym('¬', 'neg'),
      sym('∗', 'ast'),
      sym('∙', 'bullet'),
      sym('⋮', 'vdots'),
      sym('⋯', 'cdots'),
      sym('⋱', 'ddots'),
      sym('ℵ', 'aleph'),
      sym('ℶ', 'beth'),
    ],
  },
  {
    id: 'greek',
    get label() {
      return t('presentationEditor.greekLetters');
    },
    symbols: [
      sym('α', 'alpha'),
      sym('β', 'beta'),
      sym('γ', 'gamma'),
      sym('δ', 'delta'),
      sym('ϵ', 'epsilon'),
      sym('ε', 'varepsilon'),
      sym('ζ', 'zeta'),
      sym('η', 'eta'),
      sym('θ', 'theta'),
      sym('ϑ', 'vartheta'),
      sym('ι', 'iota'),
      sym('κ', 'kappa'),
      sym('λ', 'lambda'),
      sym('μ', 'mu'),
      sym('ν', 'nu'),
      sym('ξ', 'xi'),
      sym('π', 'pi'),
      sym('ϖ', 'varpi'),
      sym('ρ', 'rho'),
      sym('ϱ', 'varrho'),
      sym('σ', 'sigma'),
      sym('ς', 'varsigma'),
      sym('τ', 'tau'),
      sym('υ', 'upsilon'),
      sym('ϕ', 'phi'),
      sym('φ', 'varphi'),
      sym('χ', 'chi'),
      sym('ψ', 'psi'),
      sym('ω', 'omega'),
      sym('Γ', 'Gamma'),
      sym('Δ', 'Delta'),
      sym('Θ', 'Theta'),
      sym('Λ', 'Lambda'),
      sym('Ξ', 'Xi'),
      sym('Π', 'Pi'),
      sym('Σ', 'Sigma'),
      sym('Υ', 'Upsilon'),
      sym('Φ', 'Phi'),
      sym('Ψ', 'Psi'),
      sym('Ω', 'Omega'),
    ],
  },
  {
    id: 'letter-like',
    get label() {
      return t('presentationEditor.letterLikeSymbols');
    },
    symbols: [
      sym('ℂ', 'mathbb{C}'),
      sym('ℍ', 'mathbb{H}'),
      sym('ℕ', 'mathbb{N}'),
      sym('ℙ', 'mathbb{P}'),
      sym('ℚ', 'mathbb{Q}'),
      sym('ℝ', 'mathbb{R}'),
      sym('ℤ', 'mathbb{Z}'),
      sym('ℏ', 'hbar'),
      sym('ℓ', 'ell'),
      sym('℘', 'wp'),
      sym('ℜ', 'Re'),
      sym('ℑ', 'Im'),
      sym('ℒ', 'mathcal{L}'),
      sym('ℱ', 'mathcal{F}'),
      sym('ℋ', 'mathcal{H}'),
      sym('ℰ', 'mathcal{E}'),
      sym('℧', 'mho'),
      sym('ı', 'imath'),
      sym('ȷ', 'jmath'),
    ],
  },
  {
    id: 'operators',
    get label() {
      return t('presentationEditor.operators');
    },
    symbols: [
      sym('∘', 'circ'),
      sym('⋅', 'cdot'),
      sym('⊕', 'oplus'),
      sym('⊖', 'ominus'),
      sym('⊗', 'otimes'),
      sym('⊘', 'oslash'),
      sym('⊙', 'odot'),
      sym('∧', 'wedge'),
      sym('∨', 'vee'),
      sym('⊎', 'uplus'),
      sym('⊓', 'sqcap'),
      sym('⊔', 'sqcup'),
      sym('∖', 'setminus'),
      sym('⋆', 'star'),
      sym('†', 'dagger'),
      sym('‡', 'ddagger'),
      sym('≺', 'prec'),
      sym('≻', 'succ'),
      sym('⪯', 'preceq'),
      sym('⪰', 'succeq'),
      sym('⊂', 'subset'),
      sym('⊃', 'supset'),
      sym('⊆', 'subseteq'),
      sym('⊇', 'supseteq'),
      sym('⊥', 'perp'),
      sym('∥', 'parallel'),
      sym('∣', 'mid'),
      sym('≃', 'simeq'),
      sym('≐', 'doteq'),
      sym('≜', 'triangleq'),
      sym('≔', 'coloneqq'),
      sym('⊢', 'vdash'),
      sym('⊣', 'dashv'),
      sym('⊨', 'models'),
    ],
  },
  {
    id: 'arrows',
    get label() {
      return t('presentationEditor.arrows');
    },
    symbols: [
      sym('←', 'leftarrow'),
      sym('→', 'rightarrow'),
      sym('↑', 'uparrow'),
      sym('↓', 'downarrow'),
      sym('↔', 'leftrightarrow'),
      sym('↕', 'updownarrow'),
      sym('⇐', 'Leftarrow'),
      sym('⇒', 'Rightarrow'),
      sym('⇑', 'Uparrow'),
      sym('⇓', 'Downarrow'),
      sym('⇔', 'Leftrightarrow'),
      sym('⇕', 'Updownarrow'),
      sym('⟵', 'longleftarrow'),
      sym('⟶', 'longrightarrow'),
      sym('⟷', 'longleftrightarrow'),
      sym('⟸', 'Longleftarrow'),
      sym('⟹', 'Longrightarrow'),
      sym('⟺', 'Longleftrightarrow'),
      sym('↦', 'mapsto'),
      sym('↪', 'hookrightarrow'),
      sym('↩', 'hookleftarrow'),
      sym('⇀', 'rightharpoonup'),
      sym('⇁', 'rightharpoondown'),
      sym('↼', 'leftharpoonup'),
      sym('↽', 'leftharpoondown'),
      sym('⇌', 'rightleftharpoons'),
      sym('↗', 'nearrow'),
      sym('↘', 'searrow'),
      sym('↙', 'swarrow'),
      sym('↖', 'nwarrow'),
    ],
  },
  {
    id: 'negated',
    get label() {
      return t('presentationEditor.negatedRelations');
    },
    symbols: [
      sym('≠', 'ne'),
      sym('≮', 'nless'),
      sym('≯', 'ngtr'),
      sym('≰', 'nleq'),
      sym('≱', 'ngeq'),
      sym('∉', 'notin'),
      sym('⊈', 'nsubseteq'),
      sym('⊉', 'nsupseteq'),
      sym('≁', 'nsim'),
      sym('≇', 'ncong'),
      sym('≢', 'nequiv'),
      sym('∤', 'nmid'),
    ],
  },
  {
    id: 'geometry',
    get label() {
      return t('presentationEditor.geometry');
    },
    symbols: [
      sym('∠', 'angle'),
      sym('∡', 'measuredangle'),
      sym('⊥', 'perp'),
      sym('∥', 'parallel'),
      sym('△', 'triangle'),
      sym('□', 'square'),
      sym('°', 'degree'),
      sym('∼', 'sim'),
      sym('≅', 'cong'),
      sym('∴', 'therefore'),
      sym('∵', 'because'),
    ],
  },
];

/**
 * The Symbols gallery's groups, as in PowerPoint's Equation tab; a symbol
 * shows in the first group that has it.
 */
export const SYMBOL_GROUPS: SymbolGroup[] = (() => {
  const seen = new Set<string>();
  return GROUPS.map((group) => ({
    ...group,
    symbols: group.symbols.filter((s) => {
      const id = symbolId(s);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    }),
  }));
})();

/** What a symbol inserts into linear text. */
export function symbolText(s: EquationSymbol): string {
  if (!s.command) return s.char;
  if (/^[A-Za-z]/.test(s.command)) return `\\${s.command} `;
  return s.command;
}

/** A test-id-friendly name for a symbol: its command, or its code point. */
export function symbolId(s: EquationSymbol): string {
  if (s.command && /^[A-Za-z]+$/.test(s.command)) return s.command;
  return `u${(s.char.codePointAt(0) ?? 0).toString(16).padStart(4, '0')}`;
}

/** Linear text after inserting something at a selection, and the caret. */
export interface TemplateResult {
  text: string;
  /** Where the caret goes (a code unit offset into `text`). */
  caret: number;
}

const SLOT = '{}';

/**
 * Inserts `template` at `start..end` of `text`. A selection fills the
 * template's first empty slot (`{}`) and the caret goes to the next one;
 * otherwise the caret goes into the first slot, or after the template.
 */
export function insertTemplate(
  text: string,
  start: number,
  end: number,
  template: string
): TemplateResult {
  const [from, to] = start <= end ? [start, end] : [end, start];
  const selected = text.slice(from, to);
  let body = template;
  let caretIn = -1;
  const first = body.indexOf(SLOT);
  if (selected && first >= 0) {
    body = `${body.slice(0, first)}{${selected}}${body.slice(first + SLOT.length)}`;
    const next = body.indexOf(SLOT, first + selected.length + 2);
    caretIn = next >= 0 ? next + 1 : body.length;
  } else if (first >= 0) {
    caretIn = first + 1;
  } else {
    caretIn = body.length;
  }
  return {
    text: text.slice(0, from) + body + text.slice(to),
    caret: from + caretIn,
  };
}

/** A point of the slide in a text layout's space. */
function toLayout(layout: TextLayoutInfo, at: Point): Point | null {
  const inverse = invertAffine(layout.transform);
  return inverse ? applyAffine(inverse, at) : null;
}

/** The equation under a slide point, if any. */
export function equationAt(
  layout: TextLayoutInfo,
  at: Point
): EquationLayout | undefined {
  const p = toLayout(layout, at);
  if (!p) return undefined;
  return (layout.equations ?? []).find(
    (e) => p.x >= e.x && p.x <= e.x + e.w && p.y >= e.y && p.y <= e.y + e.h
  );
}

/** The equation a text selection covers exactly (selected as a whole). */
export function selectedEquation(
  layout: TextLayoutInfo | null | undefined,
  anchor: TextPos,
  focus: TextPos
): EquationLayout | undefined {
  if (!layout) return undefined;
  const [a, b] =
    comparePos(anchor, focus) <= 0 ? [anchor, focus] : [focus, anchor];
  if (a.paragraph !== b.paragraph || b.offset - a.offset !== 1)
    return undefined;
  return (layout.equations ?? []).find(
    (e) => e.paragraph === a.paragraph && e.index === a.offset
  );
}

/** The selection that covers an equation. */
export function equationSelection(e: { paragraph: number; index: number }): {
  anchor: TextPos;
  focus: TextPos;
} {
  return {
    anchor: { paragraph: e.paragraph, offset: e.index },
    focus: { paragraph: e.paragraph, offset: e.index + 1 },
  };
}

/** The equation the selection of edited text covers, on slide `slide`. */
export function equationOfSelection(
  slide: number,
  edit: TextEditing | null | undefined
): SelectedEquation | undefined {
  if (!edit) return undefined;
  const e = selectedEquation(
    edit.layout,
    edit.selection.anchor,
    edit.selection.focus
  );
  return e
    ? {
        slide,
        shape: edit.shape,
        ...(edit.cell ? { cell: edit.cell } : {}),
        paragraph: e.paragraph,
        index: e.index,
        latex: e.latex,
        display: e.display,
      }
    : undefined;
}

export const sameEquation = (
  a: SelectedEquation | undefined,
  b: SelectedEquation | undefined
) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Where Insert ▸ Equation puts a new equation: at the caret of the text
 * being edited (selected text on one line becomes its linear text), or in a
 * new text box when no text is being edited. An equation in an empty
 * paragraph or a new box is a display equation, as in PowerPoint.
 */
export function newEquation(
  slide: number,
  edit: TextEditing | null | undefined,
  selectedText: string
): NewEquation {
  if (!edit) return { where: { kind: 'box', slide }, text: '', display: true };
  const { anchor, focus } = edit.selection;
  const [start, end] =
    comparePos(anchor, focus) <= 0 ? [anchor, focus] : [focus, anchor];
  const convert =
    comparePos(start, end) !== 0 &&
    selectedText.trim() !== '' &&
    !selectedText.includes(OBJECT_CHAR) &&
    !selectedText.includes('\n') &&
    !selectedText.includes('\u000b');
  const empty = (edit.layout?.lines ?? [])
    .filter((l) => l.paragraph === start.paragraph)
    .every((l) => l.stops.every((s) => s.index === 0));
  return {
    where: {
      kind: 'text',
      slide,
      shape: edit.shape,
      ...(edit.cell ? { cell: edit.cell } : {}),
      at: start,
      ...(convert ? { end } : {}),
    },
    text: convert ? selectedText : '',
    display: empty && !convert,
  };
}

/** The equation inserted at `at`: the first one at or after it. */
export function insertedEquation(
  layout: TextLayoutInfo | null | undefined,
  at: TextPos
): EquationLayout | undefined {
  return (layout?.equations ?? []).find(
    (e) => comparePos({ paragraph: e.paragraph, offset: e.index }, at) >= 0
  );
}
