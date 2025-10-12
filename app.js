/*
 * Dash Token Wizard front-end logic.
 */
(function () {
  'use strict';

  const STATE_STORAGE_KEY = 'dashTokenWizardState';
  const THEME_STORAGE_KEY = 'ui.theme';
  const STEP_SEQUENCE = ['naming', 'permissions', 'distribution', 'advanced', 'registration'];
  const STEP_LABELS = {
    naming: 'Naming',
    permissions: 'Permissions',
    distribution: 'Distribution',
    advanced: 'Advanced',
    registration: 'Registration'
  };
  const CHUNK_ERROR_PATTERN = /(ChunkLoadError|Loading chunk|dynamically imported module)/i;
  const CHUNK_RECOVERY_FLAG = 'dashWizardChunkRecoveryPending';

  // Storage with localStorage fallback (keeps UI state across reloads; never persist secrets)
  const storage = (() => {
    try {
      const ls = typeof globalThis !== 'undefined' && 'localStorage' in globalThis ? globalThis.localStorage : null;
      if (!ls) {
        throw new Error('localStorage unavailable');
      }
      const k = '__wizard_test__';
      ls.setItem(k, '1');
      ls.removeItem(k);
      return ls;
    } catch {
      const store = new Map();
      return {
        getItem: (key) => (store.has(key) ? store.get(key) : null),
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: (key) => store.delete(key),
        clear: () => store.clear()
      };
    }
  })();

  const LANGUAGE_CODE_PATTERN = /^[a-z]{2}$/;

  function getStepIndex(stepId) {
    return STEP_SEQUENCE.indexOf(stepId);
  }

  function computeFurthestValidIndexFromSteps(steps) {
    let furthest = -1;
    STEP_SEQUENCE.forEach((id, index) => {
      const state = steps[id];
      if (state && state.validity === 'valid') {
        furthest = index;
      }
    });
    return furthest;
  }

  function clampFurthestIndex(value) {
    if (typeof value !== 'number' || Number.isNaN(value)) {
      return -1;
    }
    return Math.min(Math.max(Math.trunc(value), -1), STEP_SEQUENCE.length - 1);
  }

  const DEFAULT_KEEP_HISTORY = {
    transfers: true,
    mints: true,
    burns: true,
    freezes: false
  };

  const DEFAULT_CHANGE_CONTROL_FLAGS = {
    freeze: true,
    unfreeze: true,
    destroyFrozen: false,
    emergency: false,
    admin: true
  };

  const DEFAULT_WALLET_STATE = Object.freeze({
    mnemonic: '',
    privateKey: '',
    address: '',
    balance: null,
    fingerprint: ''
  });

  const DEFAULT_IDENTITY_STATE = Object.freeze({ id: '' });

  function cloneDefaultWalletState() {
    return { ...DEFAULT_WALLET_STATE };
  }

  function cloneDefaultIdentityState() {
    return { ...DEFAULT_IDENTITY_STATE };
  }

  function createDefaultWizardState() {
    const steps = STEP_SEQUENCE.reduce((accumulator, id) => {
      accumulator[id] = { id, validity: 'unknown', touched: false };
      return accumulator;
    }, {});

    return {
      active: 'naming',
      furthestValidIndex: -1,
      steps,
      runtime: {
        walletClient: null,
        walletClientFingerprint: null,
        walletInitializationError: '',
        walletInfoLoading: false
      },
      form: {
        tokenName: '',
        naming: {
          conventions: {
            localizations: {}
          },
          rows: []
        },
        permissions: {
          decimals: 2,
          baseSupply: '',
          useMaxSupply: false,
          maxSupply: '',
          keepsHistory: { ...DEFAULT_KEEP_HISTORY },
          startAsPaused: false,
          allowTransferToFrozenBalance: false
        },
        distribution: {
          cadence: {
            type: 'BlockBasedDistribution',
            intervalBlocks: '10',
            intervalSeconds: '60',
            epoch: 'monthly',
            startBlock: '',
            startTimestamp: ''
          },
          emission: {
            type: 'FixedAmount',
            amount: '100',
            min: '10',
            max: '100',
            stepCount: '4',
            decreasePerIntervalNumerator: '1',
            decreasePerIntervalDenominator: '2',
            distributionStartAmount: '500',
            trailingDistributionIntervalAmount: '25'
          }
        },
        advanced: {
          tradeMode: 'permissionless',
          changeControl: { ...DEFAULT_CHANGE_CONTROL_FLAGS }
        },
        registration: {
          method: null,
          wallet: cloneDefaultWalletState(),
          identity: cloneDefaultIdentityState(),
          preflight: {
            mobile: { qrGenerated: false },
            det: { jsonDisplayed: false },
            self: { warningAcknowledged: false }
          }
        }
      }
    };
  }

  function createEmptyLocalizationRowData() {
    return {
      code: '',
      shouldCapitalize: true,
      singular: '',
      plural: ''
    };
  }

  function normalizeLocalizationRowData(row) {
    if (!row || typeof row !== 'object') {
      return createEmptyLocalizationRowData();
    }
    const shouldCapitalize =
      typeof row.shouldCapitalize === 'boolean'
        ? row.shouldCapitalize
        : typeof row.should_capitalize === 'boolean'
          ? row.should_capitalize
          : Boolean(row.should_capitalize);
    return {
      code: typeof row.code === 'string' ? row.code : '',
      shouldCapitalize,
      singular:
        typeof row.singular === 'string'
          ? row.singular
          : typeof row.singular_form === 'string'
            ? row.singular_form
            : '',
      plural:
        typeof row.plural === 'string'
          ? row.plural
          : typeof row.plural_form === 'string'
            ? row.plural_form
            : ''
    };
  }

  function limitLocalizationRows(rows) {
    const candidates = Array.isArray(rows) ? rows : [];
    if (candidates.length === 0) {
      return [createEmptyLocalizationRowData()];
    }
    return [normalizeLocalizationRowData(candidates[0])];
  }

  function createLocalizationRecordFromRow(row) {
    const normalized = normalizeLocalizationRowData(row);
    const code = typeof normalized.code === 'string' ? normalized.code.trim() : '';
    if (!code) {
      return {};
    }
    return {
      [code]: {
        should_capitalize: Boolean(normalized.shouldCapitalize),
        singular_form: normalized.singular,
        plural_form: normalized.plural
      }
    };
  }

  function limitLocalizationRecord(record) {
    if (!record || typeof record !== 'object') {
      return {};
    }
    const keys = Object.keys(record).sort();
    if (keys.length === 0) {
      return {};
    }
    const firstKey = keys[0];
    const entry = record[firstKey];
    if (!entry || typeof entry !== 'object') {
      return {};
    }
    return {
      [firstKey]: {
        should_capitalize: Boolean(entry.should_capitalize ?? entry.shouldCapitalize),
        singular_form:
          typeof entry.singular_form === 'string'
            ? entry.singular_form
            : typeof entry.singular === 'string'
              ? entry.singular
              : '',
        plural_form:
          typeof entry.plural_form === 'string'
            ? entry.plural_form
            : typeof entry.plural === 'string'
              ? entry.plural
              : ''
      }
    };
  }

  const wizardState = loadState();
  const tokenNamePattern = createTokenNamePattern();
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const storedStatus = window.sessionStorage.getItem(CHUNK_RECOVERY_FLAG);
      if (storedStatus === 'pending') {
        window.sessionStorage.removeItem(CHUNK_RECOVERY_FLAG);
      }
    }
  } catch (error) {
    console.debug('Unable to reset chunk recovery flag', error);
  }

  const wizardElement = document.getElementById('wizard');
  const globalLiveRegion = document.getElementById('global-live-region');
  const progressItems = Array.from(document.querySelectorAll('.wizard-path__item'));

  const namingForm = document.getElementById('naming-form');
  const permissionsForm = document.getElementById('permissions-form');
  const distributionForm = document.getElementById('distribution-form');
  const advancedForm = document.getElementById('advanced-form');
  const registrationForm = document.getElementById('registration-form');

  const walletFileInput = document.getElementById('wallet-file');
  const walletMnemonicInput = document.getElementById('wallet-mnemonic');
  const walletMessage = document.getElementById('wallet-message');
  const walletAddressValue = document.getElementById('wallet-address');
  const walletBalanceValue = document.getElementById('wallet-balance');
  const walletBalanceNote = document.getElementById('wallet-balance-note');

  const identityMessage = document.getElementById('identity-message');
  const identityRegisterButton = document.getElementById('identity-register');
  const identityIdOutput = document.getElementById('identity-id');
  const identityGuidance = document.getElementById('identity-guidance');

  let walletClientInitializationPromise = null;
  let walletClientInitializationFingerprint = null;

  const tokenNameInput = document.getElementById('token-name');
  const tokenNameMessage = document.getElementById('token-name-message');
  const namingNextButton = document.getElementById('naming-next');

  const localizationWrapper = document.getElementById('localization-wrapper');
  const localizationEmptyState = document.getElementById('localization-empty-state');
  const localizationGuidance = document.getElementById('localization-guidance');
  const localizationList = document.getElementById('localization-list');
  const localizationAddButton = document.getElementById('localization-add');
  const localizationGlobalMessage = document.getElementById('localization-global-message');

  const permissionsMessage = document.getElementById('permissions-message');
  const permissionsNextButton = document.getElementById('permissions-next');

  const distributionMessage = document.getElementById('distribution-message');
  const distributionNextButton = document.getElementById('distribution-next');

  const advancedMessage = document.getElementById('advanced-message');
  const advancedNextButton = document.getElementById('advanced-next');

  let permissionsUI = createPermissionsUI(permissionsForm);
  let distributionUI = createDistributionUI(distributionForm);
  let advancedUI = createAdvancedUI(advancedForm);

  const validationTimers = {};
  const validationFingerprints = {};

  let createTokenButtonEnabled = false;
  let isCreatingToken = false;
  let chunkRecoveryScheduled = false;

  let localizationRows = [];
  let localizationRowIdCounter = 0;

  const registrationMethodsContainer = document.querySelector('.registration-methods');
  const registrationOptionLabels = registrationMethodsContainer
    ? Array.from(registrationMethodsContainer.querySelectorAll('.wizard-option'))
    : [];
  const registrationMethodInputs = registrationMethodsContainer
    ? Array.from(registrationMethodsContainer.querySelectorAll('input[name="registration-method"]'))
    : [];
  const registrationMessage = document.getElementById('registration-message');
  const createTokenButton = document.getElementById('create-new-token');
  const createTokenButtonLabel = createTokenButton ? createTokenButton.textContent.trim() : '';
  const registrationPanelMobile = document.getElementById('registration-panel-mobile');
  const registrationPanelDet = document.getElementById('registration-panel-det');
  const registrationPanelSelf = document.getElementById('registration-panel-self');
  const registrationPanels = {
    mobile: registrationPanelMobile,
    det: registrationPanelDet,
    self: registrationPanelSelf
  };
  const qrPreview = document.getElementById('qr-preview');
  const qrPreviewContent = document.getElementById('qr-preview-content');
  const qrPreviewButton = document.getElementById('qr-preview-button');
  const jsonPreview = document.getElementById('json-preview');
  const jsonPreviewContent = document.getElementById('json-preview-content');
  const jsonShowButton = document.getElementById('json-show-button');
  const jsonCopyButton = document.getElementById('json-copy-button');
  const selfWarningCheckbox = document.getElementById('self-warning-checkbox');
  const selfWarningProceedButton = document.getElementById('self-warning-proceed');
  const themeControls = Array.from(document.querySelectorAll('input[name="ui-theme"]'));

  const stepStatusElements = STEP_SEQUENCE.reduce((accumulator, step) => {
    const element = document.getElementById(`status-${step}`);
    if (element) {
      accumulator[step] = element;
    }
    return accumulator;
  }, {});

  STEP_SEQUENCE.forEach((step) => updateStepStatusUI(step));

  const initialTheme = getStoredTheme();
  setTheme(initialTheme, false);

  themeControls.forEach((input) => {
    input.addEventListener('change', () => {
      if (input.checked) {
        setTheme(input.value);
      }
    });
  });

  syncRegistrationPreflightUI();

  const namingScreen = document.getElementById('screen-naming');
  const permissionsScreen = document.getElementById('screen-permissions');
  const distributionScreen = document.getElementById('screen-distribution');
  const advancedScreen = document.getElementById('screen-advanced');
  const registrationScreen = document.getElementById('screen-registration');

  const developerMode = new URLSearchParams(window.location.search).get('dev') === '1';

  const screenDefinitions = [
    {
      id: 'naming',
      isAdvanced: false,
      shouldSkip: () => false,
      element: namingScreen
    },
    {
      id: 'permissions',
      isAdvanced: false,
      shouldSkip: () => false,
      element: permissionsScreen
    },
    {
      id: 'distribution',
      isAdvanced: false,
      shouldSkip: () => false,
      element: distributionScreen
    },
    {
      id: 'advanced',
      isAdvanced: false,
      shouldSkip: () => false,
      element: advancedScreen
    },
    {
      id: 'registration',
      isAdvanced: false,
      shouldSkip: () => false,
      element: registrationScreen
    }
  ];

  const stepForms = {
    naming: namingForm,
    permissions: permissionsForm,
    distribution: distributionForm,
    advanced: advancedForm,
    registration: registrationForm
  };

  let activeScreens = [];
  let currentScreenId = STEP_SEQUENCE.includes(wizardState.active) ? wizardState.active : STEP_SEQUENCE[0];
  currentScreenId = resolveStepTargetId(currentScreenId);
  wizardState.active = currentScreenId;
  let lastSkippedSignature = null;

  ensureNamingFormState();
  initialiseLocalizationUI();
  initialiseUI();

  if (walletFileInput) {
    walletFileInput.addEventListener('change', handleWalletFileSelection);
  }
  if (walletMnemonicInput) {
    walletMnemonicInput.addEventListener('input', handleWalletMnemonicInput);
    // evaluateWallet does not accept args; drop stray object param
    walletMnemonicInput.addEventListener('blur', () => evaluateWallet());
  }
  if (identityRegisterButton) {
    identityRegisterButton.addEventListener('click', handleIdentityRegistration);
  }

  tokenNameInput.addEventListener('input', handleNamingInput);
  tokenNameInput.addEventListener('blur', () => evaluateNaming({ touched: true }));
  if (registrationMethodsContainer) {
    registrationMethodsContainer.addEventListener('change', handleRegistrationSelection);
  }

  Object.entries(stepForms).forEach(([stepId, form]) => {
    if (!form) return;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      handleStepAdvance(stepId);
    });
  });

  const backButtons = Array.from(document.querySelectorAll('[data-step-back]'));
  backButtons.forEach((button) => {
    const stepId = button.getAttribute('data-step-back');
    if (stepId === STEP_SEQUENCE[0]) {
      button.setAttribute('tabindex', '-1');
      button.addEventListener('click', (event) => {
        event.preventDefault();
      });
      return;
    }
    button.addEventListener('click', () => goToPreviousScreen(stepId));
  });

  if (qrPreviewButton) {
    qrPreviewButton.addEventListener('click', () => {
      if (wizardState.form.registration.method !== 'mobile') {
        return;
      }
      renderQRPreview();
      const hasCanvas = Boolean(qrPreviewContent.querySelector('canvas'));
      wizardState.form.registration.preflight.mobile.qrGenerated = hasCanvas;
      evaluateRegistration({ touched: true });
      syncRegistrationPreflightUI();
    });
  }
  if (jsonShowButton) {
    jsonShowButton.addEventListener('click', () => {
      if (wizardState.form.registration.method !== 'det') {
        return;
      }
      renderJsonPreview();
      wizardState.form.registration.preflight.det.jsonDisplayed = Boolean(jsonPreviewContent.textContent && jsonPreviewContent.textContent.length > 0);
      evaluateRegistration({ touched: true });
      syncRegistrationPreflightUI();
    });
  }
  if (jsonCopyButton) {
    jsonCopyButton.addEventListener('click', copyJsonPayload);
  }
  if (createTokenButton) {
    createTokenButton.addEventListener('click', () => handleStepAdvance('registration'));
    syncCreateTokenButtonState();
  }
  if (selfWarningCheckbox) {
    selfWarningCheckbox.addEventListener('change', () => {
      if (wizardState.form.registration.preflight.self.warningAcknowledged) {
        return;
      }
      syncRegistrationPreflightUI();
    });
  }
  if (selfWarningProceedButton) {
    selfWarningProceedButton.addEventListener('click', () => {
      if (wizardState.form.registration.method !== 'self') {
        return;
      }
      const identityId = (wizardState.form.registration.identity.id || '').trim();
      if (!identityId) {
        registrationMessage.textContent = 'Register an identity before proceeding.';
        return;
      }
      if (!selfWarningCheckbox || !selfWarningCheckbox.checked) {
        registrationMessage.textContent = 'Tick “I understand the risks” before proceeding.';
        return;
      }
      wizardState.form.registration.preflight.self.warningAcknowledged = true;
      evaluateRegistration({ touched: true });
      syncRegistrationPreflightUI();
    });
  }
  document.addEventListener('keydown', handleEscapeShortcut);
  window.addEventListener('unhandledrejection', handleChunkLoadRejection);
  window.addEventListener('error', handleChunkLoadError, true);

  function initialiseUI() {
    hydrateFormsFromState();
    STEP_SEQUENCE.forEach(updateStepStatusUI);
    STEP_SEQUENCE.forEach((stepId) => {
      const step = wizardState.steps[stepId];
      evaluateStep(stepId, {
        touched: step.touched,
        silent: !step.touched
      });
    });
    updateRegistrationPreviewVisibility();
    refreshFlow({ initial: true, suppressFocus: true });
  }

  function hydrateFormsFromState() {
    const walletState = wizardState.form.registration.wallet;
    const identityState = wizardState.form.registration.identity;
    if (walletMnemonicInput) {
      walletMnemonicInput.value = walletState.mnemonic || '';
    }
    if (identityIdOutput) {
      identityIdOutput.value = identityState.id || '';
    }

    syncWalletInsights();
    syncIdentityUI();

    tokenNameInput.value = wizardState.form.tokenName || '';

    ensureNamingFormState();
    renderLocalizationRows(wizardState.form.naming.rows);
    validateLocalizationRows({ silent: true });

    if (permissionsUI && typeof permissionsUI.setValues === 'function') {
      permissionsUI.setValues(wizardState.form.permissions);
    }
    if (distributionUI && typeof distributionUI.setValues === 'function') {
      distributionUI.setValues(wizardState.form.distribution);
    }
    if (advancedUI && typeof advancedUI.setValues === 'function') {
      advancedUI.setValues(wizardState.form.advanced);
    }

    syncRegistrationSelection();
    syncRegistrationPreflightUI();
  }

  function getWalletCredentials() {
    const wallet = wizardState.form.registration.wallet;
    const mnemonic = (wallet.mnemonic || '').trim();
    const privateKey = (wallet.privateKey || '').trim();
    return { mnemonic, privateKey };
  }

  function computeWalletFingerprint({ mnemonic, privateKey }) {
    if (mnemonic) {
      return `mnemonic:${mnemonic}`;
    }
    if (privateKey) {
      return `privateKey:${privateKey}`;
    }
    return '';
  }

  function normalizeWalletBalance(rawBalance) {
    if (typeof rawBalance === 'bigint') {
      return Number(rawBalance);
    }
    if (typeof rawBalance === 'number') {
      return Number.isFinite(rawBalance) ? rawBalance : null;
    }
    if (rawBalance && typeof rawBalance === 'object') {
      if (typeof rawBalance.availableBalance === 'number') {
        return rawBalance.availableBalance;
      }
      if (typeof rawBalance.totalBalance === 'number') {
        return rawBalance.totalBalance;
      }
      if (typeof rawBalance.balance === 'number') {
        return rawBalance.balance;
      }
    }
    return null;
  }

  function formatWalletBalance(rawBalance) {
    if (rawBalance === null || typeof rawBalance === 'undefined') {
      return '—';
    }
    const numeric = typeof rawBalance === 'number' ? rawBalance : Number(rawBalance);
    if (!Number.isFinite(numeric)) {
      return '—';
    }
    if (numeric === 0) {
      return '0 DASH';
    }
    const dashValue = numeric / 1e8;
    return `${dashValue.toFixed(6)} DASH`;
  }

  function resetWalletRuntime() {
    wizardState.runtime.walletClient = null;
    wizardState.runtime.walletClientFingerprint = null;
    wizardState.runtime.walletInitializationError = '';
    wizardState.runtime.walletInfoLoading = false;
    walletClientInitializationPromise = null;
    walletClientInitializationFingerprint = null;
  }

  function resetIdentityState({ persist = false } = {}) {
    wizardState.form.registration.identity = cloneDefaultIdentityState();
    wizardState.form.registration.preflight.self.warningAcknowledged = false;
    if (identityIdOutput) {
      identityIdOutput.value = '';
    }
    if (identityMessage) {
      identityMessage.textContent = '';
    }
    if (selfWarningCheckbox) {
      selfWarningCheckbox.checked = false;
      selfWarningCheckbox.disabled = false;
    }
    if (selfWarningProceedButton) {
      selfWarningProceedButton.disabled = true;
    }
    if (persist) {
      persistState();
    }
    syncIdentityUI();
    const registrationTouched = wizardState.steps.registration.touched;
    evaluateRegistration({ touched: registrationTouched, silent: !registrationTouched });
  }

  function syncWalletInsights() {
    const wallet = wizardState.form.registration.wallet;
    if (walletAddressValue) {
      walletAddressValue.textContent = wallet.address || '—';
    }
    if (walletBalanceValue) {
      walletBalanceValue.textContent = formatWalletBalance(wallet.balance);
    }
    if (walletBalanceNote) {
      if (wizardState.runtime.walletInitializationError) {
        walletBalanceNote.textContent = wizardState.runtime.walletInitializationError;
      } else if (wizardState.runtime.walletInfoLoading) {
        walletBalanceNote.textContent = 'Fetching wallet details…';
      } else if (wallet.balance === null) {
        walletBalanceNote.textContent = 'Import a wallet to preview balance and address.';
      } else if (Number(wallet.balance) === 0) {
        walletBalanceNote.textContent = 'Balance is 0 DASH. Use the Dash testnet faucet before registering an identity.';
      } else {
        walletBalanceNote.textContent = 'Wallet ready. Identity registration requires a small spendable balance.';
      }
    }
  }

  function syncIdentityUI() {
    const wallet = wizardState.form.registration.wallet;
    const identity = wizardState.form.registration.identity;
    const method = wizardState.form.registration.method;
    const hasWalletCredentials = Boolean((wallet.mnemonic || '').trim() || (wallet.privateKey || '').trim());
    const walletValid = hasWalletCredentials;
    const loading = wizardState.runtime.walletInfoLoading;
    const hasError = Boolean(wizardState.runtime.walletInitializationError);
    const balance = wallet.balance;
    const balanceKnown = typeof balance === 'number' && Number.isFinite(balance);
    const hasSpendableBalance = balanceKnown && balance > 0;

    if (identityRegisterButton) {
      const shouldDisable = method !== 'self' || !walletValid || loading || hasError || (balanceKnown && !hasSpendableBalance);
      identityRegisterButton.disabled = shouldDisable;
    }

    if (identityGuidance) {
      if (!walletValid) {
        identityGuidance.textContent = 'Import a wallet before registering an identity.';
      } else if (hasError) {
        identityGuidance.textContent = wizardState.runtime.walletInitializationError;
      } else if (loading) {
        identityGuidance.textContent = 'Fetching wallet details…';
      } else if (balanceKnown && !hasSpendableBalance) {
        identityGuidance.textContent = 'Top up your Dash testnet wallet before continuing. Identity registration spends credits as fees.';
      } else {
        identityGuidance.textContent = identity.id
          ? 'Identity registered. Copy the identifier for future use.'
          : 'Identities enable interactions on Dash Platform. Registration spends a small portion of wallet balance.';
      }
    }
  }

  function handleWalletMnemonicInput() {
    if (!walletMnemonicInput) {
      return;
    }
    const rawValue = walletMnemonicInput.value || '';
    wizardState.form.registration.wallet.mnemonic = rawValue;
    if (rawValue.trim().length > 0) {
      wizardState.form.registration.wallet.privateKey = '';
    }
    evaluateWallet();
  }

  function extractWalletSecrets(source) {
    const result = { mnemonic: '', privateKey: '' };
    const stack = [source];
    const visited = new Set();
    while (stack.length > 0) {
      const current = stack.pop();
      if (!current || typeof current !== 'object') {
        continue;
      }
      if (visited.has(current)) {
        continue;
      }
      visited.add(current);
      if (typeof current.mnemonic === 'string' && !result.mnemonic) {
        result.mnemonic = current.mnemonic.trim();
      }
      if (typeof current.privateKey === 'string' && !result.privateKey) {
        result.privateKey = current.privateKey.trim();
      }
      Object.keys(current).forEach((key) => {
        const value = current[key];
        if (value && typeof value === 'object') {
          stack.push(value);
        }
      });
      if (result.mnemonic && result.privateKey) {
        break;
      }
    }
    return result;
  }

  function handleWalletFileSelection(event) {
    const input = event.target;
    const files = input && input.files ? Array.from(input.files) : [];
    if (!files.length) {
      return;
    }
    const file = files[0];
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const secrets = extractWalletSecrets(parsed);
        const wallet = wizardState.form.registration.wallet;
        if (secrets.mnemonic) {
          wallet.mnemonic = secrets.mnemonic;
          wallet.privateKey = '';
          if (walletMnemonicInput) {
            walletMnemonicInput.value = secrets.mnemonic;
          }
        } else if (secrets.privateKey) {
          wallet.privateKey = secrets.privateKey;
          wallet.mnemonic = '';
          if (walletMnemonicInput) {
            walletMnemonicInput.value = '';
          }
        } else {
          walletMessage.textContent = 'Wallet file must include a mnemonic or private key.';
          wallet.mnemonic = '';
          wallet.privateKey = '';
          evaluateWallet();
          return;
        }
        evaluateWallet();
      } catch (error) {
        console.debug('Wallet file parse error', error);
        walletMessage.textContent = 'Unable to read wallet file. Provide valid JSON.';
        const wallet = wizardState.form.registration.wallet;
        wallet.mnemonic = '';
        wallet.privateKey = '';
        evaluateWallet();
      } finally {
        if (input) {
          input.value = '';
        }
      }
    };
    reader.onerror = () => {
      walletMessage.textContent = 'Unable to read wallet file.';
      if (input) {
        input.value = '';
      }
    };
    reader.readAsText(file);
  }

  function evaluateWallet() {
    const wallet = wizardState.form.registration.wallet;
    const previousFingerprint = wallet.fingerprint || '';
    const credentials = getWalletCredentials();
    let valid = false;
    let message = '';

    if (credentials.mnemonic) {
      const normalized = credentials.mnemonic.replace(/\s+/g, ' ').trim();
      const words = normalized.split(' ').filter(Boolean);
      if (words.length < 12 || words.length > 24) {
        message = 'Mnemonic must contain 12 to 24 words.';
      } else {
        wallet.mnemonic = normalized;
        wallet.privateKey = '';
        valid = true;
      }
    } else if (credentials.privateKey) {
      const normalizedKey = credentials.privateKey.trim();
      if (normalizedKey.length < 30) {
        message = 'Private key must be at least 30 characters.';
      } else {
        wallet.privateKey = normalizedKey;
        wallet.mnemonic = '';
        valid = true;
      }
    } else {
      message = 'Import a wallet file or enter a mnemonic to continue.';
    }

    if (walletMessage) {
      walletMessage.textContent = valid ? '' : message;
    }

    const validation = { valid, message };

    if (!valid) {
      wallet.fingerprint = '';
      wallet.address = '';
      wallet.balance = null;
      resetWalletRuntime();
      syncWalletInsights();
      syncIdentityUI();
      persistState();
      if (wizardState.steps.registration.touched) {
        scheduleRegistrationValidation();
      }
      return validation;
    }

    const fingerprint = computeWalletFingerprint(getWalletCredentials());
    wallet.fingerprint = fingerprint;

    if (fingerprint && fingerprint !== previousFingerprint) {
      wallet.address = '';
      wallet.balance = null;
      resetWalletRuntime();
      resetIdentityState();
    }

    persistState();
    syncWalletInsights();
    syncIdentityUI();

    if (fingerprint) {
      initialiseWalletClientWithFingerprint(fingerprint);
    }

    if (wizardState.steps.registration.touched) {
      scheduleRegistrationValidation();
    }
    evaluateRegistration({ touched: wizardState.steps.registration.touched, silent: true });
    return validation;
  }

  function initialiseWalletClientWithFingerprint(fingerprint) {
    if (!fingerprint) {
      return;
    }
    if (wizardState.runtime.walletClient && wizardState.runtime.walletClientFingerprint === fingerprint) {
      return;
    }
    if (walletClientInitializationPromise && walletClientInitializationFingerprint === fingerprint) {
      return;
    }

    const credentials = getWalletCredentials();
    const wallet = wizardState.form.registration.wallet;
    wizardState.runtime.walletInfoLoading = true;
    wizardState.runtime.walletInitializationError = '';
    syncWalletInsights();
    syncIdentityUI();

    walletClientInitializationFingerprint = fingerprint;
    walletClientInitializationPromise = (async () => {
      try {
        if (!window.Dash || typeof window.Dash.Client !== 'function') {
          throw new Error('Dash SDK is unavailable. Include the Dash JS client script.');
        }
        // Enable network by default so address/balance/identity work on testnet
        const options = {
          network: 'testnet',
          wallet: { offlineMode: false }
        };
        if (credentials.mnemonic) {
          options.wallet.mnemonic = credentials.mnemonic;
        }
        if (credentials.privateKey) {
          options.wallet.privateKey = credentials.privateKey;
        }

        const client = new window.Dash.Client(options);
        wizardState.runtime.walletClient = client;
        wizardState.runtime.walletClientFingerprint = fingerprint;

        let address = '';
        let balance = null;
        try {
          address = await client.wallet.getUnusedAddress();
        } catch (error) {
          console.debug('Unable to read wallet address', error);
        }
        try {
          const reportedBalance = await client.wallet.getBalance();
          balance = normalizeWalletBalance(reportedBalance);
        } catch (error) {
          console.debug('Unable to read wallet balance', error);
        }

        wallet.address = address || '';
        wallet.balance = balance;
        wizardState.runtime.walletInitializationError = '';
      } catch (error) {
        console.debug('Wallet client initialisation failed', error);
        wizardState.runtime.walletClient = null;
        wizardState.runtime.walletClientFingerprint = null;
        wallet.address = '';
        wallet.balance = null;
        wizardState.runtime.walletInitializationError = error && error.message ? String(error.message) : 'Unable to initialise wallet client.';
      } finally {
        wizardState.runtime.walletInfoLoading = false;
        walletClientInitializationPromise = null;
        walletClientInitializationFingerprint = null;
        persistState();
        syncWalletInsights();
        syncIdentityUI();
      }
    })();
  }

  async function handleIdentityRegistration(event) {
    event.preventDefault();
    const wallet = wizardState.form.registration.wallet;
    const hasWalletCredentials = Boolean((wallet.mnemonic || '').trim() || (wallet.privateKey || '').trim());
    if (!hasWalletCredentials) {
      announce('Import a wallet before registering an identity.');
      return;
    }
    const runtimeClient = wizardState.runtime.walletClient;
    if (!runtimeClient || typeof runtimeClient.platform !== 'object') {
      evaluateWallet();
      if (!wizardState.runtime.walletClient) {
        announce('Wallet client unavailable. Confirm the Dash SDK script is loaded.');
        return;
      }
    }

    const client = wizardState.runtime.walletClient;
    if (!client) {
      announce('Wallet client unavailable.');
      return;
    }

    if (identityRegisterButton) {
      identityRegisterButton.disabled = true;
    }
    if (identityMessage) {
      identityMessage.textContent = 'Registering identity…';
    }

    try {
      const identity = await client.platform.identities.register();
      const identityId = identity && typeof identity.getId === 'function'
        ? identity.getId().toString()
        : identity?.id?.toString?.() ?? '';
      if (!identityId) {
        throw new Error('Registration succeeded without returning an identity id.');
      }
      wizardState.form.registration.identity.id = identityId;
      if (identityIdOutput) {
        identityIdOutput.value = identityId;
      }
      if (identityMessage) {
        identityMessage.textContent = 'Identity registered successfully.';
      }
      wizardState.form.registration.preflight.self.warningAcknowledged = false;
      if (selfWarningCheckbox) {
        selfWarningCheckbox.checked = false;
        selfWarningCheckbox.disabled = false;
      }
      if (selfWarningProceedButton) {
        selfWarningProceedButton.disabled = true;
      }
      syncIdentityUI();
      evaluateRegistration({ touched: true });
      announce('Identity registration complete.');
    } catch (error) {
      console.error('Identity registration failed', error);
      const reason = error && error.message ? String(error.message) : 'Identity registration failed.';
      if (identityMessage) {
        identityMessage.textContent = reason;
      }
      syncIdentityUI();
      evaluateRegistration({ touched: wizardState.steps.registration.touched, silent: true });
    } finally {
      syncIdentityUI();
    }
  }

  function handleNamingInput() {
    const touched = tokenNameInput.value.length > 0 || wizardState.steps.naming.touched;
    const validation = evaluateNaming({ touched });
    if (validation.valid) {
      const method = wizardState.form.registration.method;
      if (method === 'mobile' && wizardState.form.registration.preflight.mobile.qrGenerated) {
        renderQRPreview();
      } else if (method === 'det' && wizardState.form.registration.preflight.det.jsonDisplayed) {
        renderJsonPreview();
      }
    }
  }

  function evaluateNaming({ touched = false, silent = false } = {}) {
    const rawValue = tokenNameInput.value;
    const nameResult = validateTokenName(rawValue);

    if (touched || !silent) {
      tokenNameMessage.textContent = nameResult.valid ? '' : nameResult.message;
    } else {
      tokenNameMessage.textContent = '';
    }

    wizardState.form.tokenName = rawValue;

    const localizationResult = validateLocalizationRows({ touched, silent });
    const isValid = nameResult.valid && localizationResult.valid;

    namingNextButton.disabled = !isValid;

    updateStepStatusFromValidation('naming', { valid: isValid }, touched);

    scheduleServerValidation('naming', () => {
      const normalizedName = typeof nameResult.normalized === 'string' ? nameResult.normalized : rawValue.trim();
      const hasName = normalizedName.length > 0;
      const localizationRecord = localizationResult.record || {};
      const hasLocalizations = Object.keys(localizationRecord).length > 0;
      if (!hasName && !hasLocalizations) {
        return null;
      }
      return {
        tokenName: normalizedName,
        localizations: localizationRecord,
        rows: localizationResult.rows
      };
    });

    persistState();
    return { valid: isValid };
  }

  function evaluatePermissions({ touched = false } = {}) {
    if (!permissionsUI || typeof permissionsUI.getValues !== 'function') {
      return { valid: true, message: '' };
    }

    const values = permissionsUI.getValues();
    const keepsHistory = normalizeKeepsHistory(values.keepsHistory);
    const decimals = Number.parseInt(values.decimals, 10);

    let message = '';
    let valid = true;

    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) {
      message = 'Decimals must be between 0 and 18.';
      valid = false;
    }

    const normalizedBase = valid ? normalizeTokenAmount(values.baseSupply) : null;
    if (valid && normalizedBase === null) {
      message = 'Enter a numeric base supply.';
      valid = false;
    }

    let normalizedMax = null;
    if (valid && values.useMaxSupply) {
      normalizedMax = normalizeTokenAmount(values.maxSupply);
      if (normalizedMax === null) {
        message = 'Enter a numeric max supply or disable the limit.';
        valid = false;
      }
    }

    if (valid && normalizedMax !== null && normalizedBase !== null) {
      try {
        if (BigInt(normalizedMax) < BigInt(normalizedBase)) {
          message = 'Max supply must be greater than or equal to base supply.';
          valid = false;
        }
      } catch (error) {
        message = 'Unable to compare supply values.';
        valid = false;
      }
    }

    const result = valid ? { valid: true, message: '' } : { valid: false, message };

    permissionsMessage.textContent = touched && !result.valid ? result.message : '';
    permissionsNextButton.disabled = !result.valid;

    wizardState.form.permissions = {
      decimals: Number.isInteger(decimals) ? decimals : wizardState.form.permissions.decimals,
      baseSupply: values.baseSupply,
      useMaxSupply: Boolean(values.useMaxSupply),
      maxSupply: values.useMaxSupply ? values.maxSupply : '',
      keepsHistory,
      startAsPaused: Boolean(values.startAsPaused),
      allowTransferToFrozenBalance: Boolean(values.allowTransferToFrozenBalance)
    };

    updateStepStatusFromValidation('permissions', result, touched);
    persistState();

    if (result.valid) {
      scheduleServerValidation('permissions', () => buildPermissionsValidationPayload());
    } else {
      cancelPendingValidation('permissions');
    }

    return result;
  }

  function evaluateDistribution({ touched = false } = {}) {
    if (!distributionUI || typeof distributionUI.getValues !== 'function') {
      return { valid: true, message: '' };
    }

    const values = cloneDistributionValues(distributionUI.getValues());
    const validation = validateDistributionValues(values);

    distributionMessage.textContent = touched && !validation.valid ? validation.message : '';
    distributionNextButton.disabled = !validation.valid;

    wizardState.form.distribution = values;

    updateStepStatusFromValidation('distribution', validation, touched);
    persistState();

    if (validation.valid) {
      scheduleServerValidation('distribution', () => buildDistributionValidationPayload());
    } else {
      cancelPendingValidation('distribution');
    }

    return validation;
  }

  function evaluateAdvanced({ touched = false } = {}) {
    if (!advancedUI || typeof advancedUI.getValues !== 'function') {
      return { valid: true, message: '' };
    }

    const values = advancedUI.getValues();
    const changeControl = normalizeChangeControl(values.changeControl);
    const tradeMode = typeof values.tradeMode === 'string' ? values.tradeMode : 'permissionless';
    const allowedTradeModes = ['permissionless', 'approvalRequired', 'closed'];

    wizardState.form.advanced = {
      tradeMode,
      changeControl
    };

    let message = '';
    let valid = allowedTradeModes.includes(tradeMode);

    if (!valid) {
      message = 'Select a trade mode.';
    }

    const configuration = valid ? buildAdvancedConfiguration() : null;
    if (valid && !configuration) {
      valid = false;
      message = 'Complete the earlier steps before final validation.';
    }

    const result = valid ? { valid: true, message: '' } : { valid: false, message };

    advancedMessage.textContent = touched && !result.valid ? result.message : '';
    advancedNextButton.disabled = !result.valid;

    updateStepStatusFromValidation('advanced', result, touched);
    persistState();

    if (result.valid) {
      scheduleServerValidation('advanced', () => ({ configuration }));
    } else {
      cancelPendingValidation('advanced');
    }

    return result;
  }

  function handleRegistrationSelection(event) {
    if (!event.target || !event.target.matches('input[type="radio"][name="registration-method"]')) {
      return;
    }
    const nextValue = event.target.value || null;
    wizardState.form.registration.method = nextValue;
    syncRegistrationSelection();
    syncRegistrationPreflightUI();
    evaluateRegistration({ touched: true });
    refreshFlow({ suppressFocus: true });
  }

  function evaluateRegistration({ touched = false, silent = false } = {}) {
    const method = wizardState.form.registration.method;
    let message = '';
    let valid = false;

    if (!method) {
      message = 'Select a registration method.';
    } else if (method === 'mobile') {
      const qrGenerated = Boolean(wizardState.form.registration.preflight.mobile.qrGenerated);
      if (!qrGenerated) {
        message = 'Generate the QR codes before continuing.';
      } else {
        valid = true;
      }
    } else if (method === 'det') {
      const jsonDisplayed = Boolean(wizardState.form.registration.preflight.det.jsonDisplayed);
      if (!jsonDisplayed) {
        message = 'Show the JSON payload before continuing.';
      } else {
        valid = true;
      }
    } else if (method === 'self') {
      const wallet = wizardState.form.registration.wallet;
      const identity = wizardState.form.registration.identity;
      const hasWallet = Boolean((wallet.mnemonic || '').trim() || (wallet.privateKey || '').trim());
      const identityId = (identity.id || '').trim();
      const warningAcknowledged = Boolean(wizardState.form.registration.preflight.self.warningAcknowledged);

      if (!hasWallet) {
        message = 'Import a wallet before continuing.';
      } else if (!identityId) {
        message = 'Register an identity before continuing.';
      } else if (!warningAcknowledged) {
        message = 'Acknowledge the risks before continuing.';
      } else {
        valid = true;
      }
    } else {
      message = 'Select a valid registration method.';
    }

    if (valid) {
      message = '';
    }

    const result = valid ? { valid: true, message: '' } : { valid: false, message };
    const shouldShowMessage = !result.valid && (touched || !silent);
    const stickyStatus = registrationMessage ? registrationMessage.dataset.status : '';
    const preserveMessage = result.valid && (stickyStatus === 'success' || stickyStatus === 'loading');
    if (!preserveMessage) {
      const nextMessage = result.valid ? '' : shouldShowMessage ? result.message : '';
      if (nextMessage) {
        setRegistrationStatus('error', nextMessage);
      } else if (!result.valid && result.message) {
        setRegistrationStatus('error', result.message);
      } else if (!stickyStatus || stickyStatus === 'error') {
        setRegistrationStatus('', '');
      }
    }
    updateCreateTokenButtonAvailability(result.valid);
    updateStepStatusFromValidation('registration', result, touched);
    syncRegistrationPreflightUI();
    persistState();
    if (!silent || touched) {
      scheduleRegistrationValidation();
    }
    return result;
  }

  function restartWizard() {
    Object.keys(validationTimers).forEach((stepId) => {
      cancelPendingValidation(stepId);
    });
    Object.keys(validationFingerprints).forEach((stepId) => {
      delete validationFingerprints[stepId];
    });

    resetWalletRuntime();

    if (walletFileInput) {
      walletFileInput.value = '';
    }
    if (walletMnemonicInput) {
      walletMnemonicInput.value = '';
    }

    const freshState = createDefaultWizardState();

    wizardState.active = freshState.active;
    wizardState.furthestValidIndex = freshState.furthestValidIndex;

    STEP_SEQUENCE.forEach((stepId) => {
      const defaults = freshState.steps[stepId];
      if (wizardState.steps[stepId]) {
        wizardState.steps[stepId].id = defaults.id;
        wizardState.steps[stepId].validity = defaults.validity;
        wizardState.steps[stepId].touched = defaults.touched;
      } else {
        wizardState.steps[stepId] = { ...defaults };
      }
    });
    Object.keys(wizardState.steps).forEach((stepId) => {
      if (!STEP_SEQUENCE.includes(stepId)) {
        delete wizardState.steps[stepId];
      }
    });

    Object.assign(wizardState.runtime, freshState.runtime);

    wizardState.form.tokenName = freshState.form.tokenName;
    wizardState.form.naming = freshState.form.naming;
    wizardState.form.permissions = freshState.form.permissions;
    wizardState.form.distribution = freshState.form.distribution;
    wizardState.form.advanced = freshState.form.advanced;
    wizardState.form.registration = freshState.form.registration;

    resetIdentityState({ persist: false });

    currentScreenId = freshState.active;
    activeScreens = computeActiveScreens();
    wizardState.active = freshState.active;
    lastSkippedSignature = null;

    try {
      storage.removeItem(STATE_STORAGE_KEY);
    } catch (error) {
      console.debug('Unable to clear stored wizard state', error);
    }

    initialiseUI();

    setRegistrationStatus('', '');
    updateCreateTokenButtonAvailability(false);
    setCreateTokenBusy(false);

    persistState();

    showScreen('naming', { suppressFocus: true });

    if (tokenNameInput) {
      tokenNameInput.focus();
    }

    announce('Wizard reset. You can create another token.');
  }

  function evaluateStep(stepId, options = {}) {
    switch (stepId) {
      case 'naming':
        return evaluateNaming(options);
      case 'permissions':
        return evaluatePermissions(options);
      case 'distribution':
        return evaluateDistribution(options);
      case 'advanced':
        return evaluateAdvanced(options);
      case 'registration':
        return evaluateRegistration(options);
      default:
        return undefined;
    }
  }

  function handleStepAdvance(stepId) {
    let validation;
    switch (stepId) {
      case 'naming':
        validation = evaluateNaming({ touched: true });
        if (!validation.valid) {
          announce(validation.message || 'Complete the naming step to continue.');
          return;
        }
        goToNextScreen(stepId);
        break;
      case 'permissions':
        validation = evaluatePermissions({ touched: true });
        if (!validation.valid) {
          announce(validation.message);
          return;
        }
        goToNextScreen(stepId);
        break;
      case 'distribution':
        validation = evaluateDistribution({ touched: true });
        if (!validation.valid) {
          announce(validation.message);
          return;
        }
        goToNextScreen(stepId);
        break;
      case 'advanced':
        validation = evaluateAdvanced({ touched: true });
        if (!validation.valid) {
          announce(validation.message);
          return;
        }
        goToNextScreen(stepId);
        break;
      case 'registration':
        validation = evaluateRegistration({ touched: true });
        if (!validation.valid) {
          announce(validation.message);
          return;
        }
        handleRegistrationNext();
        break;
      default:
        break;
    }
  }

  function getStoredTheme() {
    try {
      const stored = storage.getItem(THEME_STORAGE_KEY);
      if (stored === 'light' || stored === 'dark' || stored === 'auto') {
        return stored;
      }
    } catch (error) {
      // ignore storage errors
    }
    return 'auto';
  }

  function setTheme(preference, persist = true) {
    const theme = preference === 'light' || preference === 'dark' ? preference : 'auto';
    document.documentElement.setAttribute('data-theme', theme);
    if (persist) {
      try {
        storage.setItem(THEME_STORAGE_KEY, theme);
      } catch (error) {
        // ignore storage errors
      }
    }
    syncThemeControls(theme);
  }

  function syncThemeControls(theme) {
    if (!themeControls.length) {
      return;
    }
    themeControls.forEach((input) => {
      const option = input.closest('.theme-toggle__option');
      const isActive = input.value === theme;
      input.checked = isActive;
      if (option) {
        option.classList.toggle('theme-toggle__option--active', isActive);
      }
    });
  }

  function syncRegistrationPreflightUI() {
    syncRegistrationSelection();
    const method = wizardState.form.registration.method;

    Object.entries(registrationPanels).forEach(([key, panel]) => {
      if (!panel) {
        return;
      }
      const active = method === key;
      panel.hidden = !active;
      panel.setAttribute('aria-hidden', String(!active));
    });

    if (qrPreviewButton) {
      qrPreviewButton.disabled = method !== 'mobile';
    }

    if (jsonShowButton) {
      jsonShowButton.disabled = method !== 'det';
    }

    if (jsonCopyButton) {
      const displayed = Boolean(wizardState.form.registration.preflight.det.jsonDisplayed);
      jsonCopyButton.disabled = method !== 'det' || !displayed;
    }

    if (selfWarningCheckbox) {
      const acknowledged = Boolean(wizardState.form.registration.preflight.self.warningAcknowledged);
      if (method !== 'self' && !acknowledged) {
        selfWarningCheckbox.checked = false;
      } else if (method === 'self') {
        selfWarningCheckbox.checked = acknowledged;
      }
      selfWarningCheckbox.disabled = acknowledged;
    }

    if (selfWarningProceedButton) {
      const identityId = (wizardState.form.registration.identity.id || '').trim();
      const acknowledged = Boolean(wizardState.form.registration.preflight.self.warningAcknowledged);
      const checkboxConfirmed = Boolean(selfWarningCheckbox && selfWarningCheckbox.checked);
      const canProceed = method === 'self' && !acknowledged && checkboxConfirmed && identityId.length > 0;
      selfWarningProceedButton.disabled = !canProceed;
    }

    updateRegistrationPreviewVisibility();
    syncIdentityUI();
  }

  function updateCreateTokenButtonAvailability(isEnabled) {
    createTokenButtonEnabled = Boolean(isEnabled);
    syncCreateTokenButtonState();
  }

  function setCreateTokenBusy(busy) {
    isCreatingToken = Boolean(busy);
    syncCreateTokenButtonState();
  }

  function syncCreateTokenButtonState() {
    if (!createTokenButton) {
      return;
    }
    const shouldEnable = createTokenButtonEnabled && !isCreatingToken;
    createTokenButton.disabled = !shouldEnable;
    createTokenButton.setAttribute('aria-disabled', shouldEnable ? 'false' : 'true');
    if (createTokenButtonLabel) {
      createTokenButton.textContent = isCreatingToken ? 'Creating...' : createTokenButtonLabel;
    }
    createTokenButton.classList.toggle('is-loading', isCreatingToken);
  }

  function setRegistrationStatus(status, message) {
    if (!registrationMessage) {
      return;
    }
    if (status) {
      registrationMessage.dataset.status = status;
    } else {
      delete registrationMessage.dataset.status;
    }
    registrationMessage.textContent = message || '';
  }

  async function handleRegistrationNext() {
    if (isCreatingToken) {
      return;
    }

    const nameValidation = validateTokenName(wizardState.form.tokenName || '');
    if (!nameValidation.valid) {
      updateStepState('naming', { validity: 'invalid', touched: true });
      setRegistrationStatus('error', nameValidation.message || 'Enter a valid token name.');
      announce(nameValidation.message || 'Enter a valid token name.');
      syncCreateTokenButtonState();
      return;
    }

    const method = wizardState.form.registration.method;
    if (!method) {
      setRegistrationStatus('error', 'Select a registration method before creating the token.');
      announce('Select a registration method before creating the token.');
      return;
    }

    const configuration = buildAdvancedConfiguration();
    if (!configuration) {
      setRegistrationStatus('error', 'Complete the earlier steps before creating the token.');
      announce('Complete the earlier steps before creating the token.');
      return;
    }

    const requestPayload = {
      tokenName: nameValidation.normalized,
      method,
      config: configuration
    };

    setCreateTokenBusy(true);
    setRegistrationStatus('loading', 'Creating token...');
    announce('Creating token...');

    try {
      const result = await invokeTokenCreation(requestPayload);
      const registrationDetails = getRegistrationPayload();
      console.info('[Dash Token Wizard] Token creation payload', requestPayload);
      if (result) {
        console.info('[Dash Token Wizard] Token creation result', result);
      }
      updateStepState('registration', { validity: 'valid', touched: true });
      updateFurthestValidIndex();
      const successMessage =
        result && typeof result === 'object' && result !== null && typeof result.id === 'string'
          ? `Token created successfully. Payload id: ${result.id}.`
          : 'Token created successfully.';
      setRegistrationStatus('success', successMessage);
      announce(successMessage);
      if (registrationDetails && registrationDetails.registration) {
        console.info('[Dash Token Wizard] Registration details', registrationDetails.registration);
      }
    } catch (error) {
      const message = deriveCreationErrorMessage(error);
      setRegistrationStatus('error', message);
      announce(`Token creation failed. ${message}`);
      console.error('Token creation failed', error);
    } finally {
      setCreateTokenBusy(false);
      syncRegistrationPreflightUI();
      persistState();
    }
  }

  function handleChunkLoadRejection(event) {
    const reason = event ? event.reason : null;
    if (isChunkLoadProblem(reason)) {
      attemptChunkRecovery(reason);
    }
  }

  function handleChunkLoadError(event) {
    const message =
      (event && event.error && event.error.message) ||
      (event && typeof event.message === 'string' ? event.message : '');
    if (isChunkLoadProblem(message)) {
      attemptChunkRecovery(event && event.error ? event.error : message);
    }
  }

  function isChunkLoadProblem(input) {
    if (!input) {
      return false;
    }
    const message =
      typeof input === 'string'
        ? input
        : typeof input.message === 'string'
          ? input.message
          : '';
    if (!message) {
      return false;
    }
    return CHUNK_ERROR_PATTERN.test(message);
  }

  function attemptChunkRecovery(reason) {
    if (chunkRecoveryScheduled || typeof window === 'undefined') {
      return;
    }
    chunkRecoveryScheduled = true;

    let alreadyPending = false;
    try {
      if (window.sessionStorage) {
        const current = window.sessionStorage.getItem(CHUNK_RECOVERY_FLAG);
        alreadyPending = current === 'pending';
        if (!alreadyPending) {
          window.sessionStorage.setItem(CHUNK_RECOVERY_FLAG, 'pending');
        }
      }
    } catch (error) {
      console.debug('Unable to persist chunk recovery flag', error);
    }

    if (alreadyPending) {
      return;
    }

    const message = 'A required resource failed to load. Attempting recovery…';
    setRegistrationStatus('loading', message);
    announce(message);
    console.warn('Attempting chunk recovery after failure:', reason);

    (async () => {
      try {
        if (navigator.serviceWorker) {
          const registrations = await navigator.serviceWorker.getRegistrations();
          await Promise.all(
            registrations.map((registration) => registration.unregister().catch(() => {}))
          );
        }
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map((key) => caches.delete(key).catch(() => {})));
        }
      } catch (error) {
        console.warn('Chunk recovery cleanup failed', error);
      } finally {
        try {
          window.location.reload();
        } catch (error) {
          console.error('Unable to reload after chunk recovery attempt', error);
        }
      }
    })();
  }

  async function invokeTokenCreation(requestPayload) {
    const root = typeof window !== 'undefined' ? window : globalThis;
    const handler =
      root && typeof root.onCreateToken === 'function'
        ? root.onCreateToken
        : root && typeof root.createToken === 'function'
          ? root.createToken
          : null;
    if (handler) {
      const result = handler(requestPayload);
      return result && typeof result.then === 'function' ? await result : result;
    }
    return defaultCreateTokenRequest(requestPayload);
  }

  async function defaultCreateTokenRequest(requestPayload) {
    if (typeof fetch !== 'function') {
      throw new Error('Token creation is unavailable in this environment.');
    }

    const payload = typeof requestPayload === 'object' && requestPayload !== null ? requestPayload : {};
    const endpoints = ['/api/tokens', '/api/payload'];
    let lastError = null;

    for (let index = 0; index < endpoints.length; index += 1) {
      const url = endpoints[index];
      try {
        // eslint-disable-next-line no-await-in-loop
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(payload)
        });

        const responseClone = response.clone();
        // eslint-disable-next-line no-await-in-loop
        const parseResult = await parseResponsePayload(responseClone);
        if (!response.ok) {
          const messageFromPayload = parseResult ? extractFirstErrorMessage(parseResult) : '';
          // eslint-disable-next-line no-await-in-loop
          const bodyText = await safeReadBodyText(parseResult, response);
          const errorMessage =
            messageFromPayload ||
            `HTTP ${response.status} ${response.statusText}${bodyText ? ` — ${bodyText}` : ''}`;
          const error = new Error(errorMessage);
          error.status = response.status;
          error.response = parseResult;
          if (response.status === 404 && index < endpoints.length - 1) {
            lastError = error;
            continue;
          }
          throw error;
        }
        return parseResult;
      } catch (error) {
        if (error && error.status === 404 && index < endpoints.length - 1) {
          lastError = error;
          continue;
        }
        throw error;
      }
    }

    if (lastError) {
      throw lastError;
    }
    throw new Error('Unable to create the token due to an unknown error.');
  }

  function extractFirstErrorMessage(payload) {
    if (!payload || typeof payload !== 'object') {
      return '';
    }

    if (typeof payload.error === 'string' && payload.error.trim()) {
      return payload.error.trim();
    }

    if (typeof payload.message === 'string' && payload.message.trim()) {
      return payload.message.trim();
    }

    if (Array.isArray(payload.errors)) {
      const firstString = payload.errors.find((entry) => typeof entry === 'string' && entry.trim());
      if (firstString) {
        return firstString.trim();
      }
      const nested = payload.errors
        .map((entry) => extractFirstErrorMessage(entry))
        .find((value) => value);
      if (nested) {
        return nested;
      }
    }

    if (payload.errors && typeof payload.errors === 'object') {
      const flattened = flattenErrorObject(payload.errors);
      if (flattened.length > 0) {
        return flattened[0];
      }
    }

    if (Array.isArray(payload._errors) && payload._errors.length > 0) {
      const first = payload._errors.find((entry) => typeof entry === 'string' && entry.trim());
      if (first) {
        return first.trim();
      }
    }

    return '';
  }

  async function parseResponsePayload(response) {
    if (!response || typeof response.text !== 'function') {
      return null;
    }
    const contentType = response.headers ? response.headers.get('Content-Type') || '' : '';
    if (contentType.includes('application/json')) {
      try {
        return await response.json();
      } catch (error) {
        console.debug('Failed to parse JSON response', error);
      }
    }
    try {
      const text = await response.text();
      if (!text) {
        return null;
      }
      try {
        return JSON.parse(text);
      } catch {
        return { message: text };
      }
    } catch (error) {
      console.debug('Failed to read response text', error);
      return null;
    }
  }

  async function safeReadBodyText(parsedBody, response) {
    if (parsedBody && typeof parsedBody === 'object') {
      const directMessage = extractFirstErrorMessage(parsedBody);
      if (directMessage) {
        return directMessage.slice(0, 200);
      }
    }
    try {
      if (!response || typeof response.text !== 'function' || response.bodyUsed) {
        return '';
      }
      const text = await response.text();
      return text ? text.slice(0, 200) : '';
    } catch (error) {
      console.debug('Unable to read response body for diagnostics', error);
      return '';
    }
  }

  function flattenErrorObject(source) {
    if (!source || typeof source !== 'object') {
      return [];
    }
    const collected = [];
    Object.values(source).forEach((value) => {
      if (typeof value === 'string' && value.trim()) {
        collected.push(value.trim());
      } else if (Array.isArray(value)) {
        value.forEach((entry) => {
          if (typeof entry === 'string' && entry.trim()) {
            collected.push(entry.trim());
          } else if (entry && typeof entry === 'object') {
            collected.push(...flattenErrorObject(entry));
          }
        });
      } else if (value && typeof value === 'object') {
        collected.push(...flattenErrorObject(value));
      }
    });
    return collected;
  }

  function deriveCreationErrorMessage(error) {
    if (!error) {
      return 'Unable to create the token.';
    }
    if (typeof error === 'string' && error.trim()) {
      return error.trim();
    }
    if (error instanceof Error) {
      return error.message || 'Unable to create the token.';
    }
    if (typeof error.message === 'string' && error.message.trim()) {
      return error.message.trim();
    }
    if (typeof error.response === 'object') {
      const message = extractFirstErrorMessage(error.response);
      if (message) {
        return message;
      }
    }
    return 'Unable to create the token.';
  }

  function handleEscapeShortcut(event) {
    if (event.key !== 'Escape') {
      return;
    }
    if (clearStepMessage(currentScreenId)) {
      announce('Validation message cleared');
    }
  }

  function validateTokenName(rawValue) {
    const trimmed = rawValue.trim();
    if (trimmed !== rawValue) {
      return { valid: false, message: 'Remove leading or trailing spaces.', normalized: trimmed };
    }
    if (trimmed.length === 0 || trimmed.length < 2 || trimmed.length > 64) {
      return { valid: false, message: 'Please enter a token name (2–64 characters).', normalized: trimmed };
    }
    if (!tokenNamePattern.test(trimmed)) {
      return { valid: false, message: 'Use letters, numbers, spaces, hyphen, underscore, or emoji only.', normalized: trimmed };
    }
    return { valid: true, message: '', normalized: trimmed };
  }

  function applyTokenNameValidation(result, options = {}) {
    const touched = options.touched ?? false;
    namingNextButton.disabled = !result.valid;
    if (!options.silent) {
      tokenNameMessage.textContent = result.message || '';
    }
    updateStepStatusFromValidation('naming', result, touched);
  }

  
  function ensureNamingFormState() {
    const naming = wizardState.form.naming;
    if (!naming || typeof naming !== 'object') {
      wizardState.form.naming = {
        conventions: { localizations: {} },
        rows: []
      };
      return;
    }
    if (!naming.conventions || typeof naming.conventions !== 'object') {
      naming.conventions = { localizations: {} };
    } else if (!naming.conventions.localizations || typeof naming.conventions.localizations !== 'object') {
      naming.conventions.localizations = {};
    }
    naming.conventions.localizations = limitLocalizationRecord(naming.conventions.localizations);

    if (!Array.isArray(naming.rows) || naming.rows.length === 0) {
      const record = naming.conventions.localizations || {};
      const nextRow = (() => {
        const [firstCode] = Object.keys(record);
        if (!firstCode) {
          return null;
        }
        const entry = record[firstCode];
        return normalizeLocalizationRowData({
          code: firstCode,
          shouldCapitalize: entry?.should_capitalize,
          singular: entry?.singular_form,
          plural: entry?.plural_form
        });
      })();
      naming.rows = nextRow ? [nextRow] : [];
    }

    naming.rows = limitLocalizationRows(naming.rows);
    const [primaryRow] = naming.rows;
    naming.conventions.localizations = createLocalizationRecordFromRow(primaryRow);
  }

  function initialiseLocalizationUI() {
    if (!localizationList) {
      return;
    }
    ensureNamingFormState();
    const rowsData = Array.isArray(wizardState.form.naming.rows)
      ? wizardState.form.naming.rows
      : [];
    renderLocalizationRows(limitLocalizationRows(rowsData));
    validateLocalizationRows({ silent: true });
    if (localizationAddButton && localizationWrapper) {
      localizationAddButton.setAttribute('aria-controls', localizationWrapper.id);
    }
    const registerAddHandler = (button) => {
      if (!button) {
        return;
      }
      button.addEventListener('click', () => {
        addLocalizationRow(createEmptyLocalizationRowData());
      });
    };
    registerAddHandler(localizationAddButton);
    syncLocalizationVisibility();
  }

  function renderLocalizationRows(rowsData) {
    if (!localizationList) {
      return;
    }
    localizationList.innerHTML = '';
    localizationRows = [];
    localizationRowIdCounter = 0;
    const entries = limitLocalizationRows(Array.isArray(rowsData) ? rowsData : []);
    entries.forEach((entry) => {
      addLocalizationRow(entry, { focus: false, evaluate: false });
    });
    syncLocalizationVisibility();
  }

  function addLocalizationRow(initialData = createEmptyLocalizationRowData(), options = {}) {
    if (!localizationList) {
      return null;
    }
    if (localizationRows.length >= 1) {
      const existingRow = localizationRows[0] || null;
      if (options.focus !== false && existingRow?.elements?.codeInput) {
        existingRow.elements.codeInput.focus();
      }
      if (options.evaluate !== false) {
        evaluateNaming({ touched: true });
      }
      return existingRow;
    }
    localizationRowIdCounter += 1;
    const rowId = `localization-${localizationRowIdCounter}`;
    const normalized = normalizeLocalizationRowData(initialData);
    const row = createLocalizationRow(rowId, normalized);
    localizationRows.push(row);
    localizationList.appendChild(row.elements.container);
    syncLocalizationVisibility();
    if (options.focus !== false) {
      row.elements.codeInput.focus();
    }
    if (options.evaluate !== false) {
      evaluateNaming({ touched: true });
    }
    return row;
  }

  function createLocalizationRow(rowId, data) {
    const container = document.createElement('div');
    container.className = 'localization-row';
    container.dataset.localizationRow = rowId;

    const header = document.createElement('div');
    header.className = 'localization-row__header';

    const codeField = document.createElement('div');
    codeField.className = 'wizard-field localization-row__field localization-row__field--code';
    const codeLabel = document.createElement('label');
    codeLabel.className = 'wizard-field__label';
    codeLabel.setAttribute('for', `${rowId}-code`);
    codeLabel.textContent = 'Language code';
    const codeInput = document.createElement('input');
    codeInput.className = 'wizard-field__input';
    codeInput.type = 'text';
    codeInput.id = `${rowId}-code`;
    codeInput.name = `${rowId}-code`;
    codeInput.autocomplete = 'off';
    codeInput.inputMode = 'text';
    codeInput.maxLength = 2;
    codeInput.placeholder = 'en';
    codeInput.value = (data.code || '').toLowerCase();
    const codeHint = document.createElement('p');
    codeHint.className = 'wizard-field__hint';
    codeHint.id = `${rowId}-code-hint`;
    codeHint.textContent = 'Use a 2-letter ISO 639-1 code (e.g., en).';
    const codeMessage = document.createElement('p');
    codeMessage.className = 'wizard-field__message';
    codeMessage.id = `${rowId}-code-message`;
    codeMessage.setAttribute('role', 'status');
    codeMessage.setAttribute('aria-live', 'polite');
    codeInput.setAttribute('aria-describedby', `${codeHint.id} ${codeMessage.id}`);
    codeField.append(codeLabel, codeInput, codeHint, codeMessage);

    const capitalizeLabel = document.createElement('label');
    capitalizeLabel.className = 'wizard-checkbox localization-row__checkbox';
    capitalizeLabel.setAttribute('for', `${rowId}-capitalize`);
    const capitalizeInput = document.createElement('input');
    capitalizeInput.className = 'wizard-checkbox__input';
    capitalizeInput.type = 'checkbox';
    capitalizeInput.id = `${rowId}-capitalize`;
    capitalizeInput.checked = data.shouldCapitalize !== false;
    const capitalizeText = document.createElement('span');
    capitalizeText.className = 'wizard-checkbox__label';
    capitalizeText.textContent = 'Capitalize name?';
    capitalizeLabel.append(capitalizeInput, capitalizeText);

    header.append(codeField, capitalizeLabel);

    const grid = document.createElement('div');
    grid.className = 'localization-row__grid';

    const singularField = document.createElement('div');
    singularField.className = 'wizard-field';
    const singularLabel = document.createElement('label');
    singularLabel.className = 'wizard-field__label';
    singularLabel.setAttribute('for', `${rowId}-singular`);
    singularLabel.textContent = 'Singular form';
    const singularInput = document.createElement('input');
    singularInput.className = 'wizard-field__input';
    singularInput.type = 'text';
    singularInput.id = `${rowId}-singular`;
    singularInput.name = `${rowId}-singular`;
    singularInput.placeholder = 'Token';
    singularInput.value = data.singular || '';
    const singularMessage = document.createElement('p');
    singularMessage.className = 'wizard-field__message';
    singularMessage.id = `${rowId}-singular-message`;
    singularMessage.setAttribute('role', 'status');
    singularMessage.setAttribute('aria-live', 'polite');
    singularInput.setAttribute('aria-describedby', singularMessage.id);
    singularField.append(singularLabel, singularInput, singularMessage);

    const pluralField = document.createElement('div');
    pluralField.className = 'wizard-field';
    const pluralLabel = document.createElement('label');
    pluralLabel.className = 'wizard-field__label';
    pluralLabel.setAttribute('for', `${rowId}-plural`);
    pluralLabel.textContent = 'Plural form';
    const pluralInput = document.createElement('input');
    pluralInput.className = 'wizard-field__input';
    pluralInput.type = 'text';
    pluralInput.id = `${rowId}-plural`;
    pluralInput.name = `${rowId}-plural`;
    pluralInput.placeholder = 'Tokens';
    pluralInput.value = data.plural || '';
    const pluralMessage = document.createElement('p');
    pluralMessage.className = 'wizard-field__message';
    pluralMessage.id = `${rowId}-plural-message`;
    pluralMessage.setAttribute('role', 'status');
    pluralMessage.setAttribute('aria-live', 'polite');
    pluralInput.setAttribute('aria-describedby', pluralMessage.id);
    pluralField.append(pluralLabel, pluralInput, pluralMessage);

    grid.append(singularField, pluralField);

    container.append(header, grid);

    const row = {
      id: rowId,
      elements: {
        container,
        codeInput,
        codeMessage,
        singularInput,
        singularMessage,
        pluralInput,
        pluralMessage,
        capitalizeInput
      },
      data: {
        code: codeInput.value,
        shouldCapitalize: capitalizeInput.checked,
        singular: singularInput.value,
        plural: pluralInput.value
      }
    };

    codeInput.addEventListener('input', () => handleLocalizationFieldInput(row, 'code', codeInput.value));
    codeInput.addEventListener('blur', () => handleLocalizationFieldInput(row, 'code', codeInput.value.trim().toLowerCase()));
    singularInput.addEventListener('input', () => handleLocalizationFieldInput(row, 'singular', singularInput.value));
    pluralInput.addEventListener('input', () => handleLocalizationFieldInput(row, 'plural', pluralInput.value));
    capitalizeInput.addEventListener('change', () => handleLocalizationCheckboxChange(row, capitalizeInput.checked));

    return row;
  }

  function showLocalizationForm() {
    if (localizationWrapper) {
      localizationWrapper.hidden = false;
    }
    if (localizationEmptyState) {
      localizationEmptyState.hidden = false;
    }
    if (localizationGuidance) {
      localizationGuidance.hidden = true;
      localizationGuidance.setAttribute('aria-hidden', 'true');
    }
    if (localizationAddButton) {
      localizationAddButton.setAttribute('aria-expanded', 'true');
    }
  }

  function hideLocalizationForm() {
    if (localizationWrapper) {
      localizationWrapper.hidden = true;
    }
    if (localizationEmptyState) {
      localizationEmptyState.hidden = false;
    }
    if (localizationGuidance) {
      localizationGuidance.hidden = false;
      localizationGuidance.removeAttribute('aria-hidden');
    }
    if (localizationGlobalMessage) {
      localizationGlobalMessage.textContent = '';
    }
    if (localizationAddButton) {
      localizationAddButton.setAttribute('aria-expanded', 'false');
    }
  }

  function syncLocalizationVisibility() {
    const hasRows = localizationRows.length > 0;
    if (hasRows) {
      showLocalizationForm();
    } else {
      hideLocalizationForm();
    }
  }

  function handleLocalizationFieldInput(row, field, value) {
    if (!row || !row.elements) {
      return;
    }
    if (field === 'code') {
      const normalized = (value || '').toLowerCase();
      row.data.code = normalized;
      if (row.elements.codeInput.value !== normalized) {
        row.elements.codeInput.value = normalized;
      }
    } else if (field === 'singular') {
      row.data.singular = value;
    } else if (field === 'plural') {
      row.data.plural = value;
    }
    evaluateNaming({ touched: true });
  }

  function handleLocalizationCheckboxChange(row, checked) {
    if (!row) {
      return;
    }
    row.data.shouldCapitalize = Boolean(checked);
    evaluateNaming({ touched: true });
  }

  function applyLocalizationRowErrors(row, errors, visibility = {}) {
    const showCode = visibility.showCode ?? true;
    const showSingular = visibility.showSingular ?? true;
    const showPlural = visibility.showPlural ?? true;
    if (row.elements.codeMessage) {
      row.elements.codeMessage.textContent = showCode ? errors.code || '' : '';
    }
    toggleAriaInvalid(row.elements.codeInput, showCode && Boolean(errors.code));
    if (row.elements.singularMessage) {
      row.elements.singularMessage.textContent = showSingular ? errors.singular || '' : '';
    }
    toggleAriaInvalid(row.elements.singularInput, showSingular && Boolean(errors.singular));
    if (row.elements.pluralMessage) {
      row.elements.pluralMessage.textContent = showPlural ? errors.plural || '' : '';
    }
    toggleAriaInvalid(row.elements.pluralInput, showPlural && Boolean(errors.plural));
  }

  function toggleAriaInvalid(element, isInvalid) {
    if (!element) {
      return;
    }
    if (isInvalid) {
      element.setAttribute('aria-invalid', 'true');
    } else {
      element.removeAttribute('aria-invalid');
    }
  }

  function validateLocalizationRows({ touched = false, silent = false } = {}) {
    if (!localizationList) {
      return { valid: false, record: {}, reasons: ['Add at least one localization.'] };
    }

    let rowsData = localizationRows.map((row) => {
      const data = {
        code: row.elements.codeInput.value || '',
        shouldCapitalize: row.elements.capitalizeInput.checked,
        singular: row.elements.singularInput.value || '',
        plural: row.elements.pluralInput.value || ''
      };
      row.data = data;
      return data;
    });

    rowsData = limitLocalizationRows(rowsData);
    localizationRows.slice(0, rowsData.length).forEach((row, index) => {
      row.data = rowsData[index];
    });

    const reasons = [];
    const record = {};
    let hasValidEntry = false;
    const hasAnyInput = rowsData.some((data) => {
      return data.code.trim().length > 0 || data.singular.trim().length > 0 || data.plural.trim().length > 0;
    });

    rowsData.forEach((data, index) => {
      const row = localizationRows[index];
      if (!row) {
        return;
      }
      const trimmedCode = data.code.trim();
      const trimmedSingular = data.singular.trim();
      const trimmedPlural = data.plural.trim();
      const errors = { code: '', singular: '', plural: '' };
      const showRowErrors = touched || hasAnyInput;

      if (trimmedCode.length === 0) {
        if (showRowErrors) {
          errors.code = 'Enter a language code.';
        }
      } else if (!LANGUAGE_CODE_PATTERN.test(trimmedCode)) {
        errors.code = 'Use a 2-letter lowercase code.';
        reasons.push(`Localization ${index + 1} language code: Enter a 2-letter lowercase ISO 639-1 value.`);
      }

      if (trimmedSingular.length === 0) {
        if (showRowErrors) {
          errors.singular = 'Enter a singular name.';
        }
        reasons.push(`Localization ${index + 1} singular form: Enter a singular name.`);
      } else if (trimmedSingular !== data.singular) {
        errors.singular = 'Remove leading or trailing spaces.';
        reasons.push(`Localization ${index + 1} singular form: Remove leading or trailing spaces.`);
      }

      if (trimmedPlural.length === 0) {
        if (showRowErrors) {
          errors.plural = 'Enter a plural name.';
        }
        reasons.push(`Localization ${index + 1} plural form: Enter a plural name.`);
      } else if (trimmedPlural !== data.plural) {
        errors.plural = 'Remove leading or trailing spaces.';
        reasons.push(`Localization ${index + 1} plural form: Remove leading or trailing spaces.`);
      }

      if (!silent) {
        applyLocalizationRowErrors(row, errors, {
          showCode: showRowErrors,
          showSingular: showRowErrors,
          showPlural: showRowErrors
        });
      }

      if (!errors.code && !errors.singular && !errors.plural) {
        hasValidEntry = true;
        record[trimmedCode] = {
          should_capitalize: Boolean(data.shouldCapitalize),
          singular_form: trimmedSingular,
          plural_form: trimmedPlural
        };
      }
    });

    const sortedRecord = {};
    Object.keys(record)
      .sort()
      .forEach((key) => {
        sortedRecord[key] = record[key];
      });

    ensureNamingFormState();
    wizardState.form.naming.rows = rowsData.map((data) => ({
      code: data.code,
      shouldCapitalize: Boolean(data.shouldCapitalize),
      singular: data.singular,
      plural: data.plural
    }));
    wizardState.form.naming.rows = limitLocalizationRows(wizardState.form.naming.rows);
    wizardState.form.naming.conventions.localizations = limitLocalizationRecord(sortedRecord);

    if (localizationGlobalMessage) {
      if (!hasValidEntry && (touched || hasAnyInput)) {
        localizationGlobalMessage.textContent = 'Add at least one localization before continuing.';
      } else if (hasValidEntry) {
        localizationGlobalMessage.textContent = '';
      }
    }

    syncLocalizationVisibility();

    if (!hasValidEntry) {
      reasons.push('Add at least one localization.');
    }

    const uniqueReasons = Array.from(new Set(reasons));
    const valid = hasValidEntry && uniqueReasons.length === 0;
    const rowsForServer = rowsData.map((data) => ({
      code: data.code,
      should_capitalize: Boolean(data.shouldCapitalize),
      singular_form: data.singular,
      plural_form: data.plural
    }));

    return {
      valid,
      record: sortedRecord,
      reasons: uniqueReasons,
      rows: rowsForServer
    };
  }


  function showScreen(screenId, { suppressFocus = false } = {}) {
    screenId = resolveStepTargetId(screenId);

    if (!activeScreens.some((definition) => definition.id === screenId)) {
      if (activeScreens.length === 0) {
        return;
      }
      screenId = activeScreens[0].id;
      screenId = resolveStepTargetId(screenId);
    }

    currentScreenId = screenId;

    screenDefinitions.forEach((definition) => {
      const isActiveDefinition = activeScreens.some((active) => active.id === definition.id);
      const shouldShow = isActiveDefinition && definition.id === screenId;

      if (definition.element) {
        if (shouldShow) {
          definition.element.classList.add('wizard-screen--active');
          definition.element.removeAttribute('hidden');
          if (!suppressFocus) {
            const targetHeading = definition.element.querySelector('h1');
            if (targetHeading) {
              requestAnimationFrame(() => targetHeading.focus({ preventScroll: false }));
            }
          }
        } else {
          definition.element.classList.remove('wizard-screen--active');
          definition.element.setAttribute('hidden', '');
        }
      }
    });

    if (wizardState.active !== screenId) {
      wizardState.active = screenId;
      persistState();
    }

    wizardElement.dataset.activeStep = screenId;
    updateProgressIndicator(screenId);
    const activeStepState = wizardState.steps[screenId];
    evaluateStep(screenId, {
      touched: activeStepState ? activeStepState.touched : false,
      silent: activeStepState ? !activeStepState.touched : false
    });
  }

  function updateProgressIndicator(activeStepId) {
    progressItems.forEach((item) => {
      const step = item.getAttribute('data-step');
      const status = getStepStatus(step);
      item.removeAttribute('aria-current');
      item.classList.remove('is-active', 'is-complete', 'is-future');

      if (step === activeStepId) {
        item.classList.add('is-active');
        item.setAttribute('aria-current', 'step');
      } else if (status === 'valid') {
        item.classList.add('is-complete');
      } else {
        item.classList.add('is-future');
      }
    });
  }

  function syncRegistrationSelection() {
    const selectedValue = wizardState.form.registration.method;
    registrationMethodInputs.forEach((input) => {
      input.checked = input.value === selectedValue;
    });
    registrationOptionLabels.forEach((label) => {
      const input = label.querySelector('input[name="registration-method"]');
      const isSelected = Boolean(input && input.value === selectedValue);
      if (input) {
        input.checked = isSelected;
      }
      label.classList.toggle('wizard-option--selected', isSelected);
      label.setAttribute('aria-checked', String(isSelected));
    });
  }

  function updateRegistrationPreviewVisibility() {
    const method = wizardState.form.registration.method;
    const qrReady = Boolean(wizardState.form.registration.preflight.mobile.qrGenerated);
    if (qrPreview) {
      if (method === 'mobile' && qrReady) {
        qrPreview.hidden = false;
        if (!qrPreviewContent.querySelector('canvas')) {
          requestAnimationFrame(renderQRPreview);
        }
      } else {
        qrPreview.hidden = true;
        qrPreviewContent.innerHTML = '';
      }
    }

    const jsonReady = Boolean(wizardState.form.registration.preflight.det.jsonDisplayed);
    if (jsonPreview) {
      if (method === 'det' && jsonReady) {
        jsonPreview.hidden = false;
        renderJsonPreview();
      } else {
        jsonPreview.hidden = true;
        jsonPreviewContent.textContent = '';
      }
    }
  }

  function getStepState(stepId) {
    return wizardState.steps[stepId];
  }

  function getStepStatus(stepId) {
    const step = getStepState(stepId);
    return step ? step.validity : 'unknown';
  }

  function updateStepState(stepId, updates) {
    const step = getStepState(stepId);
    if (!step) {
      return;
    }

    const previousValidity = step.validity;
    const previousTouched = step.touched;

    if (typeof updates.validity === 'string') {
      step.validity = updates.validity;
    }

    if (updates.touched) {
      step.touched = true;
    }

    const validityChanged = step.validity !== previousValidity;
    const touchedChanged = step.touched !== previousTouched;

    if (validityChanged) {
      updateFurthestValidIndex();
      if (step.validity !== 'valid') {
        const currentIndex = getStepIndex(currentScreenId);
        const invalidIndex = getStepIndex(stepId);
        if (invalidIndex !== -1 && currentIndex !== -1 && invalidIndex < currentIndex) {
          showScreen(stepId);
        }
      }
    }

    if (validityChanged) {
      document.dispatchEvent(new CustomEvent('status-changed', {
        detail: { stepId, validity: step.validity }
      }));
    }

    if (validityChanged || touchedChanged) {
      updateStepStatusUI(stepId);
      updateProgressIndicator(currentScreenId);
    }
  }

  function updateStepStatusUI(stepId) {
    const element = stepStatusElements[stepId];
    if (!element) {
      return;
    }
    const status = getStepStatus(stepId);
    const label = STEP_LABELS[stepId] || stepId;

    element.classList.remove('valid', 'invalid');

    let text = '';
    let ariaLabel = '';
    let ariaHidden = true;
    let className = '';

    if (status === 'valid') {
      text = 'Valid';
      ariaLabel = `${label} step status: Valid`;
      ariaHidden = false;
      className = 'valid';
    } else if (status === 'invalid') {
      text = 'Invalid';
      ariaLabel = `${label} step status: Invalid`;
      ariaHidden = false;
      className = 'invalid';
    } else if (stepId !== STEP_SEQUENCE[0]) {
      text = 'Invalid';
      ariaLabel = `${label} step status: Invalid`;
      ariaHidden = false;
      className = 'invalid';
    }

    if (stepId === 'naming' && !text.trim()) {
      text = 'Invalid';
      className = className || 'invalid';
      ariaLabel = ariaLabel || `${label} step status: Invalid`;
      ariaHidden = false;
    }

    if (element.textContent !== text) {
      element.textContent = text;
    }

    if (className) {
      element.classList.add(className);
    }

    if (ariaHidden) {
      element.removeAttribute('aria-label');
      element.setAttribute('aria-hidden', 'true');
      element.hidden = true;
    } else {
      element.setAttribute('aria-label', ariaLabel);
      element.setAttribute('aria-hidden', 'false');
      element.hidden = false;
    }

    element.dataset.status = status;
  }

  function updateStepStatusFromValidation(stepId, validation, touched) {
    const step = getStepState(stepId);
    const nextTouched = touched || (step && step.touched);
    let nextValidity = step ? step.validity : 'unknown';
    if (validation.valid) {
      nextValidity = 'valid';
    } else if (nextTouched) {
      nextValidity = 'invalid';
    } else {
      nextValidity = 'unknown';
    }
    updateStepState(stepId, { validity: nextValidity, touched: nextTouched });
  }

  function clearStepMessage(stepId) {
    switch (stepId) {
      case 'naming':
        if (tokenNameMessage.textContent) {
          tokenNameMessage.textContent = '';
          return true;
        }
        break;
      case 'permissions':
        if (permissionsMessage.textContent) {
          permissionsMessage.textContent = '';
          return true;
        }
        break;
      case 'distribution':
        if (distributionMessage.textContent) {
          distributionMessage.textContent = '';
          return true;
        }
        break;
      case 'advanced':
        if (advancedMessage.textContent) {
          advancedMessage.textContent = '';
          return true;
        }
        break;
      case 'registration':
        if (registrationMessage.textContent) {
          registrationMessage.textContent = '';
          return true;
        }
        break;
      default:
        break;
    }
    return false;
  }

  function loadState() {
    const fallback = createDefaultWizardState();
    try {
      const stored = storage.getItem(STATE_STORAGE_KEY);
      if (!stored) {
        return fallback;
      }
      const parsed = JSON.parse(stored);
      const state = createDefaultWizardState();
      let storedFurthestIndex = null;

      if (parsed && typeof parsed === 'object') {
        if (typeof parsed.active === 'string' && STEP_SEQUENCE.includes(parsed.active)) {
          state.active = parsed.active;
        }
        if (typeof parsed.furthestValidIndex === 'number') {
          storedFurthestIndex = clampFurthestIndex(parsed.furthestValidIndex);
        }

        STEP_SEQUENCE.forEach((stepId) => {
          const persisted = parsed.steps && parsed.steps[stepId];
          const legacyStatus = parsed.stepStatus && parsed.stepStatus[stepId];
          const stepState = state.steps[stepId];

          if (persisted && typeof persisted === 'object') {
            if (persisted.validity === 'valid' || persisted.validity === 'invalid' || persisted.validity === 'unknown') {
              stepState.validity = persisted.validity;
            }
            if (typeof persisted.touched === 'boolean') {
              stepState.touched = persisted.touched;
            }
          } else if (legacyStatus === 'valid' || legacyStatus === 'invalid') {
            stepState.validity = legacyStatus;
            stepState.touched = true;
          }
        });

        const form = parsed.form && typeof parsed.form === 'object' ? parsed.form : {};

        if (typeof form.tokenName === 'string') {
          state.form.tokenName = form.tokenName;
        }

        if (form.naming && typeof form.naming === 'object') {
          const namingForm = form.naming;
          if (Array.isArray(namingForm.rows)) {
            const normalizedRows = namingForm.rows.map((row) => ({
              code: typeof row.code === 'string' ? row.code : '',
              shouldCapitalize:
                typeof row.shouldCapitalize === 'boolean'
                  ? row.shouldCapitalize
                  : Boolean(row.should_capitalize),
              singular:
                typeof row.singular === 'string'
                  ? row.singular
                  : typeof row.singular_form === 'string'
                    ? row.singular_form
                    : '',
              plural:
                typeof row.plural === 'string'
                  ? row.plural
                  : typeof row.plural_form === 'string'
                    ? row.plural_form
                    : ''
            }));
            state.form.naming.rows = limitLocalizationRows(normalizedRows);
          }
          const namingConventions =
            namingForm.conventions && typeof namingForm.conventions === 'object'
              ? namingForm.conventions
              : null;
          const localizationSource =
            (namingConventions && namingConventions.localizations) ||
            (namingForm.localizations && typeof namingForm.localizations === 'object' ? namingForm.localizations : null);
          if (localizationSource && typeof localizationSource === 'object') {
            const record = {};
            Object.keys(localizationSource).forEach((code) => {
              const entry = localizationSource[code];
              if (!entry || typeof entry !== 'object') {
                return;
              }
              const singular = typeof entry.singular_form === 'string'
                ? entry.singular_form
                : typeof entry.singular === 'string'
                  ? entry.singular
                  : '';
              const plural = typeof entry.plural_form === 'string'
                ? entry.plural_form
                : typeof entry.plural === 'string'
                  ? entry.plural
                  : '';
              record[code] = {
                should_capitalize: Boolean(entry.should_capitalize ?? entry.shouldCapitalize),
                singular_form: singular,
                plural_form: plural
              };
            });
            state.form.naming.conventions.localizations = record;
          }
        }

        if (form.permissions && typeof form.permissions === 'object') {
          const permissions = form.permissions;
          if (Number.isInteger(permissions.decimals)) {
            state.form.permissions.decimals = permissions.decimals;
          }
          if (typeof permissions.baseSupply === 'string') {
            state.form.permissions.baseSupply = permissions.baseSupply;
          }
          state.form.permissions.useMaxSupply = Boolean(permissions.useMaxSupply);
          if (typeof permissions.maxSupply === 'string') {
            state.form.permissions.maxSupply = permissions.maxSupply;
          }
          state.form.permissions.keepsHistory = normalizeKeepsHistory(permissions.keepsHistory);
          state.form.permissions.startAsPaused = Boolean(permissions.startAsPaused);
          state.form.permissions.allowTransferToFrozenBalance = Boolean(permissions.allowTransferToFrozenBalance);
        }

        if (form.distribution && typeof form.distribution === 'object' &&
          (form.distribution.cadence || form.distribution.emission)) {
          state.form.distribution = cloneDistributionValues(form.distribution);
        }

        if (form.advanced && typeof form.advanced === 'object') {
          if (typeof form.advanced.tradeMode === 'string') {
            state.form.advanced.tradeMode = form.advanced.tradeMode;
          }
          state.form.advanced.changeControl = normalizeChangeControl(form.advanced.changeControl);
        }

        const registrationFormData = form.registration && typeof form.registration === 'object' ? form.registration : {};
        const walletSource = registrationFormData.wallet && typeof registrationFormData.wallet === 'object'
          ? registrationFormData.wallet
          : (form.wallet && typeof form.wallet === 'object' ? form.wallet : null);
        if (walletSource) {
          const wallet = state.form.registration.wallet;
          wallet.mnemonic = '';
          wallet.privateKey = '';
          if (typeof walletSource.address === 'string') {
            wallet.address = walletSource.address;
          }
          if (typeof walletSource.balance === 'number' && Number.isFinite(walletSource.balance)) {
            wallet.balance = walletSource.balance;
          } else if (typeof walletSource.balance === 'string') {
            const parsedBalance = Number.parseFloat(walletSource.balance);
            if (Number.isFinite(parsedBalance)) {
              wallet.balance = parsedBalance;
            }
          }
          wallet.fingerprint = '';
        }

        const identitySource = registrationFormData.identity && typeof registrationFormData.identity === 'object'
          ? registrationFormData.identity
          : (form.identity && typeof form.identity === 'object' ? form.identity : null);
        if (identitySource && typeof identitySource.id === 'string') {
          state.form.registration.identity.id = identitySource.id;
        }

        if (typeof registrationFormData.method === 'string') {
          const methodValue = registrationFormData.method.trim();
          state.form.registration.method = methodValue ? methodValue : null;
        } else if (registrationFormData.method === null) {
          state.form.registration.method = null;
        }
        const preflight = registrationFormData.preflight;
        if (preflight && typeof preflight === 'object') {
          state.form.registration.preflight = {
            mobile: {
              qrGenerated: Boolean(
                preflight.mobile && (
                  (typeof preflight.mobile.qrGenerated !== 'undefined'
                    ? preflight.mobile.qrGenerated
                    : preflight.mobile.qrPrepared)
                )
              )
            },
            det: {
              jsonDisplayed: Boolean(
                preflight.det && (
                  (typeof preflight.det.jsonDisplayed !== 'undefined'
                    ? preflight.det.jsonDisplayed
                    : preflight.det.jsonPreviewed)
                )
              )
            },
            self: {
              warningAcknowledged: Boolean(preflight.self && preflight.self.warningAcknowledged)
            }
          };
        } else if (typeof parsed.registrationMethod === 'string') {
          const legacyMethod = parsed.registrationMethod.trim();
          state.form.registration.method = legacyMethod ? legacyMethod : null;
        }
      }


      if (!state.form.naming || typeof state.form.naming !== 'object') {
        state.form.naming = {
          conventions: { localizations: {} },
          rows: []
        };
      }

      if (!state.form.naming.conventions || typeof state.form.naming.conventions !== 'object') {
        state.form.naming.conventions = { localizations: {} };
      }
      if (!state.form.naming.conventions.localizations || typeof state.form.naming.conventions.localizations !== 'object') {
        state.form.naming.conventions.localizations = {};
      }

      state.form.naming.conventions.localizations = limitLocalizationRecord(state.form.naming.conventions.localizations);
      const record = state.form.naming.conventions.localizations;

      if (!Array.isArray(state.form.naming.rows) || state.form.naming.rows.length === 0) {
        const [firstCode] = Object.keys(record);
        if (firstCode) {
          const entry = record[firstCode];
          state.form.naming.rows = limitLocalizationRows([
            {
              code: firstCode,
              should_capitalize: entry?.should_capitalize,
              singular: entry?.singular_form,
              plural: entry?.plural_form
            }
          ]);
        } else {
          state.form.naming.rows = limitLocalizationRows([]);
        }
      } else {
        state.form.naming.rows = limitLocalizationRows(state.form.naming.rows);
      }

      const [loadedRow] = state.form.naming.rows;
      state.form.naming.conventions.localizations = createLocalizationRecordFromRow(loadedRow);

      const computedFurthest = computeFurthestValidIndexFromSteps(state.steps);
      state.furthestValidIndex = storedFurthestIndex === null
        ? computedFurthest
        : Math.max(computedFurthest, storedFurthestIndex);

      return state;
    } catch (error) {
      console.warn('Unable to read wizard state:', error);
      return fallback;
    }
  }

  function persistState() {
    try {
      const limitedRows = limitLocalizationRows(
        Array.isArray(wizardState.form.naming?.rows) ? wizardState.form.naming.rows : []
      );
      const limitedRecord = limitLocalizationRecord(wizardState.form.naming?.conventions?.localizations);
      wizardState.form.naming.rows = limitedRows;
      if (!wizardState.form.naming.conventions || typeof wizardState.form.naming.conventions !== 'object') {
        wizardState.form.naming.conventions = { localizations: {} };
      }
      wizardState.form.naming.conventions.localizations = limitedRecord;

      const snapshot = {
        active: wizardState.active,
        furthestValidIndex: wizardState.furthestValidIndex,
        steps: STEP_SEQUENCE.reduce((accumulator, stepId) => {
          const step = wizardState.steps[stepId];
          accumulator[stepId] = {
            id: stepId,
            validity: step.validity,
            touched: step.touched
          };
          return accumulator;
        }, {}),
        form: {
          tokenName: wizardState.form.tokenName,
          naming: {
            rows: limitedRows.map((row) => ({
              code: row.code || '',
              shouldCapitalize: Boolean(row.shouldCapitalize),
              singular: row.singular || '',
              plural: row.plural || ''
            })),
            conventions: {
              localizations: cloneLocalizationsRecord(limitedRecord)
            }
          },
          permissions: {
            decimals: wizardState.form.permissions.decimals,
            baseSupply: wizardState.form.permissions.baseSupply,
            useMaxSupply: wizardState.form.permissions.useMaxSupply,
            maxSupply: wizardState.form.permissions.maxSupply,
            keepsHistory: normalizeKeepsHistory(wizardState.form.permissions.keepsHistory),
            startAsPaused: Boolean(wizardState.form.permissions.startAsPaused),
            allowTransferToFrozenBalance: Boolean(wizardState.form.permissions.allowTransferToFrozenBalance)
          },
          distribution: cloneDistributionValues(wizardState.form.distribution),
          advanced: {
            tradeMode: wizardState.form.advanced.tradeMode,
            changeControl: normalizeChangeControl(wizardState.form.advanced.changeControl)
          },
          registration: {
            wallet: {
              // Never persist secrets; only mark presence
              mnemonic: wizardState.form.registration.wallet.mnemonic ? '__present__' : '',
              privateKey: wizardState.form.registration.wallet.privateKey ? '__present__' : '',
              address: wizardState.form.registration.wallet.address,
              balance: wizardState.form.registration.wallet.balance,
              fingerprint: ''
            },
            identity: {
              id: wizardState.form.registration.identity.id
            },
            method: wizardState.form.registration.method,
            preflight: {
              mobile: { qrGenerated: Boolean(wizardState.form.registration.preflight.mobile.qrGenerated) },
              det: { jsonDisplayed: Boolean(wizardState.form.registration.preflight.det.jsonDisplayed) },
              self: { warningAcknowledged: Boolean(wizardState.form.registration.preflight.self.warningAcknowledged) }
            }
          }
        }
      };
      storage.setItem(STATE_STORAGE_KEY, JSON.stringify(snapshot));
    } catch (error) {
      console.warn('Unable to persist wizard state:', error);
    }
  }

  function renderQRPreview() {
    if (wizardState.form.registration.method !== 'mobile') {
      return;
    }

    const payload = getRegistrationPayload();
    const serialized = JSON.stringify(payload, null, 2);
    let chunks = chunkPayloadIntoQRCodes(serialized);

    if (chunks.length === 0) {
      chunks = ['{}'];
    }

    const total = chunks.length;

    qrPreviewContent.innerHTML = '';

    chunks.forEach((chunk, index) => {
      const tile = document.createElement('div');
      tile.className = 'wizard-qr__tile';
      tile.setAttribute('data-chunk', String(index + 1));
      tile.setAttribute('data-total', String(total));

      const label = document.createElement('span');
      label.className = 'wizard-qr__tile-label';
      label.textContent = `${index + 1}/${total}`;
      label.setAttribute('aria-hidden', 'true');

      const canvas = document.createElement('canvas');
      canvas.width = 180;
      canvas.height = 180;
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `QR code chunk ${index + 1} of ${total}`);

      tile.appendChild(label);
      tile.appendChild(canvas);
      qrPreviewContent.appendChild(tile);

      const qr = TinyQR.create({ element: canvas, size: 180 });
      qr.render(chunk);
    });
  }

  function renderJsonPreview() {
    if (wizardState.form.registration.method !== 'det') {
      return;
    }

    const payload = getRegistrationPayload();
    const serialized = JSON.stringify(payload, null, 2);
    jsonPreviewContent.textContent = serialized;
  }

  function copyJsonPayload() {
    if (wizardState.form.registration.method !== 'det') {
      return;
    }

    if (!jsonPreviewContent.textContent) {
      renderJsonPreview();
    }

    const serialized = jsonPreviewContent.textContent || '';
    if (!serialized) {
      announce('Nothing to copy yet.');
      return;
    }

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(serialized)
        .then(() => announce('JSON payload copied to clipboard.'), () => fallbackCopyToClipboard(serialized));
    } else {
      fallbackCopyToClipboard(serialized);
    }
  }

  function scheduleServerValidation(stepId, payloadFactory) {
    if (typeof fetch !== 'function') {
      return;
    }

    if (validationTimers[stepId]) {
      clearTimeout(validationTimers[stepId]);
    }

    validationTimers[stepId] = setTimeout(() => {
      const payload = payloadFactory();
      if (!payload) {
        cancelPendingValidation(stepId);
        return;
      }

      const fingerprint = JSON.stringify(payload);
      validationFingerprints[stepId] = fingerprint;
      sendServerValidation(stepId, payload, fingerprint);
      delete validationTimers[stepId];
    }, 250);
  }

  async function sendServerValidation(stepId, payload, fingerprint) {
    try {
      const response = await fetch('/api/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ stepId, payload })
      });

      if (validationFingerprints[stepId] !== fingerprint) {
        return;
      }

      if (response.status === 400) {
        updateStepState(stepId, { validity: 'invalid', touched: true });
        applyServerValidation(stepId, { stepId, validity: 'invalid', reasons: [] });
        delete validationFingerprints[stepId];
        return;
      }

      if (!response.ok) {
        delete validationFingerprints[stepId];
        return;
      }

      const result = await response.json();
      if (!result || result.stepId !== stepId) {
        delete validationFingerprints[stepId];
        return;
      }

      delete validationFingerprints[stepId];
      applyServerValidation(stepId, result);
    } catch (error) {
      delete validationFingerprints[stepId];
      console.debug('Validation request failed', error);
    }
  }

  function scheduleRegistrationValidation() {
    scheduleServerValidation('registration', buildRegistrationValidationPayload);
  }

  function applyServerValidation(stepId, result) {
    const validity = result.validity === 'valid' ? 'valid' : result.validity === 'invalid' ? 'invalid' : null;
    if (!validity) {
      return;
    }

    updateStepState(stepId, { validity, touched: true });

    const reason = Array.isArray(result.reasons) && result.reasons.length ? result.reasons[0] : '';

    switch (stepId) {
      case 'naming': {
        const reasons = Array.isArray(result.reasons) ? result.reasons : [];
        const nameReason = reasons.find((entry) => entry && !entry.startsWith('Localization ') && entry !== 'Add at least one localization.');
        if (validity === 'valid') {
          tokenNameMessage.textContent = '';
          namingNextButton.disabled = false;
        } else {
          tokenNameMessage.textContent = nameReason || '';
          namingNextButton.disabled = true;
          validateLocalizationRows({ touched: true });
        }
        break;
      }
      case 'permissions':
        if (validity === 'valid') {
          permissionsMessage.textContent = '';
          permissionsNextButton.disabled = false;
        } else {
          permissionsMessage.textContent = reason || 'Review the supply configuration.';
          permissionsNextButton.disabled = true;
        }
        break;
      case 'distribution':
        if (validity === 'valid') {
          distributionMessage.textContent = '';
          distributionNextButton.disabled = false;
        } else {
          distributionMessage.textContent = reason || 'Distribution settings are invalid.';
          distributionNextButton.disabled = true;
        }
        break;
      case 'advanced':
        if (validity === 'valid') {
          advancedMessage.textContent = '';
          advancedNextButton.disabled = false;
        } else {
          advancedMessage.textContent = reason || 'Advanced configuration is invalid.';
          advancedNextButton.disabled = true;
        }
        break;
      case 'registration':
        if (validity === 'valid') {
          registrationMessage.textContent = '';
        } else {
          registrationMessage.textContent = reason || 'Complete the registration prerequisites.';
        }
        updateCreateTokenButtonAvailability(validity === 'valid');
        syncRegistrationPreflightUI();
        break;
      default:
        break;
    }

    persistState();
  }

  function fallbackCopyToClipboard(text) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'absolute';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();

    try {
      const successful = document.execCommand('copy');
      announce(successful ? 'JSON payload copied to clipboard.' : 'Unable to copy JSON automatically.');
    } catch (error) {
      announce('Unable to copy JSON automatically.');
    } finally {
      textarea.remove();
    }
  }

  function createPermissionsUI(form) {
    if (!form) {
      return null;
    }
    const fieldset = form.querySelector('.wizard-fieldset');
    if (!fieldset) {
      return null;
    }

    fieldset.innerHTML = `
      <legend class="wizard-field__label">Token supply controls</legend>
      <div class="wizard-field">
        <label class="wizard-field__label" for="permissions-decimals">Decimals</label>
        <input class="wizard-field__input" id="permissions-decimals" name="permissions-decimals" type="number" min="0" max="18" step="1" required>
        <p class="wizard-field__hint">0-18 decimal places supported.</p>
      </div>
      <div class="wizard-field">
        <label class="wizard-field__label" for="permissions-base-supply">Base supply</label>
        <input class="wizard-field__input" id="permissions-base-supply" name="permissions-base-supply" type="text" inputmode="numeric" pattern="\\d*" placeholder="100000" autocomplete="off" required>
        <p class="wizard-field__hint">Whole token amount created at genesis.</p>
      </div>
      <div class="wizard-field wizard-field--checkbox">
        <label class="wizard-checkbox" for="permissions-use-max">
          <input class="wizard-checkbox__input" id="permissions-use-max" type="checkbox">
          <span class="wizard-checkbox__label">Limit total supply</span>
        </label>
      </div>
      <div class="wizard-field" id="permissions-max-field">
        <label class="wizard-field__label" for="permissions-max-supply">Max supply</label>
        <input class="wizard-field__input" id="permissions-max-supply" name="permissions-max-supply" type="text" inputmode="numeric" pattern="\\d*" placeholder="500000" autocomplete="off">
        <p class="wizard-field__hint">Leave blank to allow unlimited growth.</p>
      </div>
      <fieldset class="wizard-fieldset wizard-fieldset--nested" id="permissions-history">
        <legend class="wizard-field__label">History tracking</legend>
        <div class="wizard-field wizard-field--checkbox">
          <label class="wizard-checkbox" for="permissions-history-transfers">
            <input class="wizard-checkbox__input" id="permissions-history-transfers" type="checkbox">
            <span class="wizard-checkbox__label">Track transfers</span>
          </label>
        </div>
        <div class="wizard-field wizard-field--checkbox">
          <label class="wizard-checkbox" for="permissions-history-mints">
            <input class="wizard-checkbox__input" id="permissions-history-mints" type="checkbox">
            <span class="wizard-checkbox__label">Track mints</span>
          </label>
        </div>
        <div class="wizard-field wizard-field--checkbox">
          <label class="wizard-checkbox" for="permissions-history-burns">
            <input class="wizard-checkbox__input" id="permissions-history-burns" type="checkbox">
            <span class="wizard-checkbox__label">Track burns</span>
          </label>
        </div>
        <div class="wizard-field wizard-field--checkbox">
          <label class="wizard-checkbox" for="permissions-history-freezes">
            <input class="wizard-checkbox__input" id="permissions-history-freezes" type="checkbox">
            <span class="wizard-checkbox__label">Track freezes</span>
          </label>
        </div>
      </fieldset>
      <div class="wizard-field wizard-field--checkbox">
        <label class="wizard-checkbox" for="permissions-start-paused">
          <input class="wizard-checkbox__input" id="permissions-start-paused" type="checkbox">
          <span class="wizard-checkbox__label">Start the token paused</span>
        </label>
      </div>
      <div class="wizard-field wizard-field--checkbox">
        <label class="wizard-checkbox" for="permissions-allow-frozen">
          <input class="wizard-checkbox__input" id="permissions-allow-frozen" type="checkbox">
          <span class="wizard-checkbox__label">Allow transfers to frozen balances</span>
        </label>
      </div>
    `;

    const decimalsInput = form.querySelector('#permissions-decimals');
    const baseSupplyInput = form.querySelector('#permissions-base-supply');
    const maxSupplyToggle = form.querySelector('#permissions-use-max');
    const maxSupplyField = form.querySelector('#permissions-max-field');
    const maxSupplyInput = form.querySelector('#permissions-max-supply');
    const startPausedInput = form.querySelector('#permissions-start-paused');
    const allowFrozenInput = form.querySelector('#permissions-allow-frozen');
    const keepsHistoryInputs = {
      transfers: form.querySelector('#permissions-history-transfers'),
      mints: form.querySelector('#permissions-history-mints'),
      burns: form.querySelector('#permissions-history-burns'),
      freezes: form.querySelector('#permissions-history-freezes')
    };

    function syncMaxSupplyVisibility(checked) {
      if (!maxSupplyField || !maxSupplyInput) {
        return;
      }
      if (checked) {
        maxSupplyField.removeAttribute('hidden');
        maxSupplyInput.removeAttribute('disabled');
      } else {
        maxSupplyField.setAttribute('hidden', '');
        maxSupplyInput.value = '';
        maxSupplyInput.setAttribute('disabled', '');
      }
    }

    const inputs = [decimalsInput, baseSupplyInput, maxSupplyInput];
    inputs.forEach((input) => {
      if (!input) return;
      input.addEventListener('input', () => evaluatePermissions({ touched: true }));
    });

    Object.values(keepsHistoryInputs).forEach((input) => {
      if (!input) return;
      input.addEventListener('change', () => evaluatePermissions({ touched: true }));
    });

    if (maxSupplyToggle) {
      maxSupplyToggle.addEventListener('change', () => {
        syncMaxSupplyVisibility(maxSupplyToggle.checked);
        evaluatePermissions({ touched: true });
      });
    }

    if (startPausedInput) {
      startPausedInput.addEventListener('change', () => evaluatePermissions({ touched: true }));
    }
    if (allowFrozenInput) {
      allowFrozenInput.addEventListener('change', () => evaluatePermissions({ touched: true }));
    }

    syncMaxSupplyVisibility(Boolean(maxSupplyToggle && maxSupplyToggle.checked));

    return {
      setValues(values = {}) {
        if (decimalsInput) {
          const storedDecimals = Number.isInteger(values.decimals) ? values.decimals : '';
          decimalsInput.value = storedDecimals === '' ? '' : String(storedDecimals);
        }
        if (baseSupplyInput) {
          baseSupplyInput.value = typeof values.baseSupply === 'string' ? values.baseSupply : '';
        }
        const useMax = Boolean(values.useMaxSupply);
        if (maxSupplyToggle) {
          maxSupplyToggle.checked = useMax;
        }
        if (maxSupplyInput) {
          maxSupplyInput.value = useMax && typeof values.maxSupply === 'string' ? values.maxSupply : '';
        }
        syncMaxSupplyVisibility(useMax);

        const history = normalizeKeepsHistory(values.keepsHistory);
        Object.entries(keepsHistoryInputs).forEach(([key, input]) => {
          if (input) {
            input.checked = Boolean(history[key]);
          }
        });

        if (startPausedInput) {
          startPausedInput.checked = Boolean(values.startAsPaused);
        }
        if (allowFrozenInput) {
          allowFrozenInput.checked = Boolean(values.allowTransferToFrozenBalance);
        }
      },
      getValues() {
        const keepsHistory = {};
        Object.entries(keepsHistoryInputs).forEach(([key, input]) => {
          keepsHistory[key] = Boolean(input && input.checked);
        });
        return {
          decimals: decimalsInput ? decimalsInput.value : '',
          baseSupply: baseSupplyInput ? baseSupplyInput.value.trim() : '',
          useMaxSupply: Boolean(maxSupplyToggle && maxSupplyToggle.checked),
          maxSupply: maxSupplyInput ? maxSupplyInput.value.trim() : '',
          keepsHistory,
          startAsPaused: Boolean(startPausedInput && startPausedInput.checked),
          allowTransferToFrozenBalance: Boolean(allowFrozenInput && allowFrozenInput.checked)
        };
      }
    };
  }

  function createDistributionUI(form) {
    if (!form) {
      return null;
    }
    const fieldset = form.querySelector('.wizard-fieldset');
    if (!fieldset) {
      return null;
    }

    fieldset.innerHTML = `
      <legend class="wizard-field__label">Emission schedule</legend>
      <div class="wizard-field">
        <label class="wizard-field__label" for="distribution-emission-type">Emission type</label>
        <select class="wizard-field__input" id="distribution-emission-type" name="distribution-emission-type">
          <option value="BlockBasedDistribution">Block based</option>
          <option value="TimeBasedDistribution">Time based</option>
          <option value="EpochBasedDistribution">Epoch based</option>
        </select>
      </div>
      <div class="wizard-field" data-cadence-field="BlockBasedDistribution">
        <label class="wizard-field__label" for="distribution-interval-blocks">Blocks per emission</label>
        <input class="wizard-field__input" id="distribution-interval-blocks" type="number" min="1" step="1" placeholder="10">
        <p class="wizard-field__hint">Number of blocks between emissions.</p>
        <label class="wizard-field__label wizard-field__label--secondary" for="distribution-start-block">Start block (optional)</label>
        <input class="wizard-field__input" id="distribution-start-block" type="number" min="0" step="1" placeholder="0">
      </div>
      <div class="wizard-field" data-cadence-field="TimeBasedDistribution">
        <label class="wizard-field__label" for="distribution-interval-seconds">Seconds per emission</label>
        <input class="wizard-field__input" id="distribution-interval-seconds" type="number" min="1" step="1" placeholder="60">
        <p class="wizard-field__hint">Time between emissions.</p>
        <label class="wizard-field__label wizard-field__label--secondary" for="distribution-start-timestamp">Start timestamp (ISO, optional)</label>
        <input class="wizard-field__input" id="distribution-start-timestamp" type="text" placeholder="2025-01-01T00:00:00Z">
      </div>
      <div class="wizard-field" data-cadence-field="EpochBasedDistribution">
        <label class="wizard-field__label" for="distribution-epoch">Epoch identifier</label>
        <input class="wizard-field__input" id="distribution-epoch" type="text" placeholder="monthly">
        <p class="wizard-field__hint">Name of the epoch cadence (e.g. weekly, monthly).</p>
      </div>
      <div class="wizard-field">
        <label class="wizard-field__label" for="distribution-function-type">Emission function</label>
        <select class="wizard-field__input" id="distribution-function-type" name="distribution-function-type">
          <option value="FixedAmount">Fixed amount</option>
          <option value="Random">Random amount</option>
          <option value="StepDecreasingAmount">Step decreasing amount</option>
        </select>
      </div>
      <div class="wizard-field-group" data-function-field="FixedAmount">
        <div class="wizard-field">
          <label class="wizard-field__label" for="distribution-fixed-amount">Amount per emission</label>
          <input class="wizard-field__input" id="distribution-fixed-amount" type="text" inputmode="numeric" pattern="\\d*" placeholder="100">
        </div>
      </div>
      <div class="wizard-field-group" data-function-field="Random">
        <div class="wizard-field">
          <label class="wizard-field__label" for="distribution-random-min">Minimum amount</label>
          <input class="wizard-field__input" id="distribution-random-min" type="text" inputmode="numeric" pattern="\\d*" placeholder="10">
        </div>
        <div class="wizard-field">
          <label class="wizard-field__label" for="distribution-random-max">Maximum amount</label>
          <input class="wizard-field__input" id="distribution-random-max" type="text" inputmode="numeric" pattern="\\d*" placeholder="100">
        </div>
      </div>
      <div class="wizard-field-group" data-function-field="StepDecreasingAmount">
        <div class="wizard-field">
          <label class="wizard-field__label" for="distribution-step-count">Step count</label>
          <input class="wizard-field__input" id="distribution-step-count" type="number" min="1" step="1" placeholder="4">
        </div>
        <div class="wizard-field">
          <label class="wizard-field__label" for="distribution-step-numerator">Decrease numerator</label>
          <input class="wizard-field__input" id="distribution-step-numerator" type="number" min="0" step="1" placeholder="1">
        </div>
        <div class="wizard-field">
          <label class="wizard-field__label" for="distribution-step-denominator">Decrease denominator</label>
          <input class="wizard-field__input" id="distribution-step-denominator" type="number" min="1" step="1" placeholder="2">
        </div>
        <div class="wizard-field">
          <label class="wizard-field__label" for="distribution-step-start">Start amount</label>
          <input class="wizard-field__input" id="distribution-step-start" type="text" inputmode="numeric" pattern="\\d*" placeholder="500">
        </div>
        <div class="wizard-field">
          <label class="wizard-field__label" for="distribution-step-trailing">Trailing interval amount</label>
          <input class="wizard-field__input" id="distribution-step-trailing" type="text" inputmode="numeric" pattern="\\d*" placeholder="50">
        </div>
        <div class="wizard-field">
          <label class="wizard-field__label" for="distribution-step-offset">Start offset (optional)</label>
          <input class="wizard-field__input" id="distribution-step-offset" type="number" min="0" step="1" placeholder="0">
        </div>
        <div class="wizard-field">
          <label class="wizard-field__label" for="distribution-step-max-interval">Max intervals (optional)</label>
          <input class="wizard-field__input" id="distribution-step-max-interval" type="number" min="1" step="1" placeholder="128">
        </div>
        <div class="wizard-field">
          <label class="wizard-field__label" for="distribution-step-min-value">Minimum value (optional)</label>
          <input class="wizard-field__input" id="distribution-step-min-value" type="number" min="0" step="1" placeholder="0">
        </div>
      </div>
    `;

    const typeSelect = form.querySelector('#distribution-emission-type');
    const functionSelect = form.querySelector('#distribution-function-type');

    const cadenceContainers = Array.from(form.querySelectorAll('[data-cadence-field]'));
    const functionContainers = Array.from(form.querySelectorAll('[data-function-field]'));

    const blockIntervalInput = form.querySelector('#distribution-interval-blocks');
    const blockStartInput = form.querySelector('#distribution-start-block');
    const timeIntervalInput = form.querySelector('#distribution-interval-seconds');
    const timeStartInput = form.querySelector('#distribution-start-timestamp');
    const epochInput = form.querySelector('#distribution-epoch');

    const fixedAmountInput = form.querySelector('#distribution-fixed-amount');
    const randomMinInput = form.querySelector('#distribution-random-min');
    const randomMaxInput = form.querySelector('#distribution-random-max');
    const stepCountInput = form.querySelector('#distribution-step-count');
    const stepNumeratorInput = form.querySelector('#distribution-step-numerator');
    const stepDenominatorInput = form.querySelector('#distribution-step-denominator');
    const stepStartInput = form.querySelector('#distribution-step-start');
    const stepTrailingInput = form.querySelector('#distribution-step-trailing');
    const stepOffsetInput = form.querySelector('#distribution-step-offset');
    const stepMaxIntervalInput = form.querySelector('#distribution-step-max-interval');
    const stepMinValueInput = form.querySelector('#distribution-step-min-value');

    function syncCadence() {
      const active = typeSelect ? typeSelect.value : 'BlockBasedDistribution';
      cadenceContainers.forEach((container) => {
        if (!container) return;
        const target = container.getAttribute('data-cadence-field');
        container.toggleAttribute('hidden', target !== active);
      });
    }

    function syncFunctionFields() {
      const active = functionSelect ? functionSelect.value : 'FixedAmount';
      functionContainers.forEach((container) => {
        if (!container) return;
        const target = container.getAttribute('data-function-field');
        container.toggleAttribute('hidden', target !== active);
      });
    }

    if (typeSelect) {
      typeSelect.addEventListener('change', () => {
        syncCadence();
        evaluateDistribution({ touched: true });
      });
    }

    if (functionSelect) {
      functionSelect.addEventListener('change', () => {
        syncFunctionFields();
        evaluateDistribution({ touched: true });
      });
    }

    const watchedInputs = [
      blockIntervalInput,
      blockStartInput,
      timeIntervalInput,
      timeStartInput,
      epochInput,
      fixedAmountInput,
      randomMinInput,
      randomMaxInput,
      stepCountInput,
      stepNumeratorInput,
      stepDenominatorInput,
      stepStartInput,
      stepTrailingInput,
      stepOffsetInput,
      stepMaxIntervalInput,
      stepMinValueInput
    ];

    watchedInputs.forEach((input) => {
      if (!input) return;
      const eventName = input.tagName === 'SELECT' ? 'change' : 'input';
      input.addEventListener(eventName, () => evaluateDistribution({ touched: true }));
    });

    syncCadence();
    syncFunctionFields();

    return {
      setValues(values = {}) {
        if (typeSelect && values.cadence && typeof values.cadence.type === 'string') {
          typeSelect.value = values.cadence.type;
        }
        if (functionSelect && values.emission && typeof values.emission.type === 'string') {
          functionSelect.value = values.emission.type;
        }

        if (values.cadence) {
          if (blockIntervalInput) {
            blockIntervalInput.value = values.cadence.intervalBlocks || '';
          }
          if (blockStartInput) {
            blockStartInput.value = values.cadence.startBlock || '';
          }
          if (timeIntervalInput) {
            timeIntervalInput.value = values.cadence.intervalSeconds || '';
          }
          if (timeStartInput) {
            timeStartInput.value = values.cadence.startTimestamp || '';
          }
          if (epochInput) {
            epochInput.value = values.cadence.epoch || '';
          }
        }

        if (values.emission) {
          if (fixedAmountInput) {
            fixedAmountInput.value = values.emission.amount || '';
          }
          if (randomMinInput) {
            randomMinInput.value = values.emission.min || '';
          }
          if (randomMaxInput) {
            randomMaxInput.value = values.emission.max || '';
          }
          if (stepCountInput) {
            stepCountInput.value = values.emission.stepCount || '';
          }
          if (stepNumeratorInput) {
            stepNumeratorInput.value = values.emission.decreasePerIntervalNumerator || '';
          }
          if (stepDenominatorInput) {
            stepDenominatorInput.value = values.emission.decreasePerIntervalDenominator || '';
          }
          if (stepStartInput) {
            stepStartInput.value = values.emission.distributionStartAmount || '';
          }
          if (stepTrailingInput) {
            stepTrailingInput.value = values.emission.trailingDistributionIntervalAmount || '';
          }
          if (stepOffsetInput) {
            stepOffsetInput.value = values.emission.startDecreasingOffset || '';
          }
          if (stepMaxIntervalInput) {
            stepMaxIntervalInput.value = values.emission.maxIntervalCount || '';
          }
          if (stepMinValueInput) {
            stepMinValueInput.value = values.emission.minValue || '';
          }
        }

        syncCadence();
        syncFunctionFields();
      },
      getValues() {
        return {
          cadence: {
            type: typeSelect ? typeSelect.value : 'BlockBasedDistribution',
            intervalBlocks: blockIntervalInput ? blockIntervalInput.value.trim() : '',
            startBlock: blockStartInput ? blockStartInput.value.trim() : '',
            intervalSeconds: timeIntervalInput ? timeIntervalInput.value.trim() : '',
            startTimestamp: timeStartInput ? timeStartInput.value.trim() : '',
            epoch: epochInput ? epochInput.value.trim() : ''
          },
          emission: {
            type: functionSelect ? functionSelect.value : 'FixedAmount',
            amount: fixedAmountInput ? fixedAmountInput.value.trim() : '',
            min: randomMinInput ? randomMinInput.value.trim() : '',
            max: randomMaxInput ? randomMaxInput.value.trim() : '',
            stepCount: stepCountInput ? stepCountInput.value.trim() : '',
            decreasePerIntervalNumerator: stepNumeratorInput ? stepNumeratorInput.value.trim() : '',
            decreasePerIntervalDenominator: stepDenominatorInput ? stepDenominatorInput.value.trim() : '',
            distributionStartAmount: stepStartInput ? stepStartInput.value.trim() : '',
            trailingDistributionIntervalAmount: stepTrailingInput ? stepTrailingInput.value.trim() : '',
            startDecreasingOffset: stepOffsetInput ? stepOffsetInput.value.trim() : '',
            maxIntervalCount: stepMaxIntervalInput ? stepMaxIntervalInput.value.trim() : '',
            minValue: stepMinValueInput ? stepMinValueInput.value.trim() : ''
          }
        };
      }
    };
  }

  function createAdvancedUI(form) {
    if (!form) {
      return null;
    }

    const existingField = form.querySelector('.wizard-field');
    if (existingField) {
      existingField.remove();
    }

    const container = document.createElement('div');
    container.className = 'advanced-fields';
    container.innerHTML = `
      <div class="wizard-field">
        <label class="wizard-field__label" for="advanced-trade-mode">Marketplace mode</label>
        <select class="wizard-field__input" id="advanced-trade-mode" name="advanced-trade-mode">
          <option value="permissionless">Permissionless</option>
          <option value="approvalRequired">Approval required</option>
          <option value="closed">Not tradeable</option>
        </select>
      </div>
      <fieldset class="wizard-fieldset wizard-fieldset--nested" id="advanced-change-control">
        <legend class="wizard-field__label">Change-control toggles</legend>
        <div class="wizard-field wizard-field--checkbox">
          <label class="wizard-checkbox" for="advanced-ctrl-freeze">
            <input class="wizard-checkbox__input" id="advanced-ctrl-freeze" type="checkbox" checked>
            <span class="wizard-checkbox__label">Allow freezing</span>
          </label>
        </div>
        <div class="wizard-field wizard-field--checkbox">
          <label class="wizard-checkbox" for="advanced-ctrl-unfreeze">
            <input class="wizard-checkbox__input" id="advanced-ctrl-unfreeze" type="checkbox" checked>
            <span class="wizard-checkbox__label">Allow unfreezing</span>
          </label>
        </div>
        <div class="wizard-field wizard-field--checkbox">
          <label class="wizard-checkbox" for="advanced-ctrl-destroy">
            <input class="wizard-checkbox__input" id="advanced-ctrl-destroy" type="checkbox">
            <span class="wizard-checkbox__label">Allow destroying frozen balances</span>
          </label>
        </div>
        <div class="wizard-field wizard-field--checkbox">
          <label class="wizard-checkbox" for="advanced-ctrl-emergency">
            <input class="wizard-checkbox__input" id="advanced-ctrl-emergency" type="checkbox">
            <span class="wizard-checkbox__label">Allow emergency actions</span>
          </label>
        </div>
        <div class="wizard-field wizard-field--checkbox">
          <label class="wizard-checkbox" for="advanced-ctrl-admin">
            <input class="wizard-checkbox__input" id="advanced-ctrl-admin" type="checkbox" checked>
            <span class="wizard-checkbox__label">Admin overrides enabled</span>
          </label>
        </div>
      </fieldset>
    `;

    const referenceNode = advancedMessage ? advancedMessage : form.querySelector('.wizard-field__message');
    form.insertBefore(container, referenceNode || form.lastElementChild);

    const tradeModeSelect = form.querySelector('#advanced-trade-mode');
    const changeControlInputs = {
      freeze: form.querySelector('#advanced-ctrl-freeze'),
      unfreeze: form.querySelector('#advanced-ctrl-unfreeze'),
      destroyFrozen: form.querySelector('#advanced-ctrl-destroy'),
      emergency: form.querySelector('#advanced-ctrl-emergency'),
      admin: form.querySelector('#advanced-ctrl-admin')
    };

    if (tradeModeSelect) {
      tradeModeSelect.addEventListener('change', () => evaluateAdvanced({ touched: true }));
    }

    Object.values(changeControlInputs).forEach((input) => {
      if (!input) return;
      input.addEventListener('change', () => evaluateAdvanced({ touched: true }));
    });

    return {
      setValues(values = {}) {
        if (tradeModeSelect && typeof values.tradeMode === 'string') {
          tradeModeSelect.value = values.tradeMode;
        }
        const normalized = normalizeChangeControl(values.changeControl);
        Object.entries(changeControlInputs).forEach(([key, input]) => {
          if (input) {
            input.checked = Boolean(normalized[key]);
          }
        });
      },
      getValues() {
        const changeControl = {};
        Object.entries(changeControlInputs).forEach(([key, input]) => {
          changeControl[key] = Boolean(input && input.checked);
        });
        return {
          tradeMode: tradeModeSelect ? tradeModeSelect.value : 'permissionless',
          changeControl
        };
      }
    };
  }

  function normalizeTokenAmount(value) {
    if (value === null || value === undefined) {
      return null;
    }
    const normalized = String(value).trim();
    if (!normalized) {
      return null;
    }
    if (!/^\d+$/.test(normalized)) {
      return null;
    }
    const stripped = normalized.replace(/^0+(?=\d)/, '');
    return stripped.length ? stripped : '0';
  }

  function normalizeKeepsHistory(input) {
    const defaults = { ...DEFAULT_KEEP_HISTORY };
    if (!input || typeof input !== 'object') {
      return defaults;
    }
    const result = {};
    Object.keys(defaults).forEach((key) => {
      result[key] = Boolean(input[key]);
    });
    return result;
  }

  function normalizeChangeControl(input) {
    const defaults = { ...DEFAULT_CHANGE_CONTROL_FLAGS };
    if (!input || typeof input !== 'object') {
      return defaults;
    }
    const result = {};
    Object.keys(defaults).forEach((key) => {
      result[key] = key in input ? Boolean(input[key]) : defaults[key];
    });
    return result;
  }

  function cloneDistributionValues(values = {}) {
    const cadence = values.cadence && typeof values.cadence === 'object' ? values.cadence : {};
    const emission = values.emission && typeof values.emission === 'object' ? values.emission : {};
    return {
      cadence: {
        type: typeof cadence.type === 'string' ? cadence.type : 'BlockBasedDistribution',
        intervalBlocks: typeof cadence.intervalBlocks === 'string' ? cadence.intervalBlocks : '',
        startBlock: typeof cadence.startBlock === 'string' ? cadence.startBlock : '',
        intervalSeconds: typeof cadence.intervalSeconds === 'string' ? cadence.intervalSeconds : '',
        startTimestamp: typeof cadence.startTimestamp === 'string' ? cadence.startTimestamp : '',
        epoch: typeof cadence.epoch === 'string' ? cadence.epoch : ''
      },
      emission: {
        type: typeof emission.type === 'string' ? emission.type : 'FixedAmount',
        amount: typeof emission.amount === 'string' ? emission.amount : '',
        min: typeof emission.min === 'string' ? emission.min : '',
        max: typeof emission.max === 'string' ? emission.max : '',
        stepCount: typeof emission.stepCount === 'string' ? emission.stepCount : '',
        decreasePerIntervalNumerator: typeof emission.decreasePerIntervalNumerator === 'string' ? emission.decreasePerIntervalNumerator : '',
        decreasePerIntervalDenominator: typeof emission.decreasePerIntervalDenominator === 'string' ? emission.decreasePerIntervalDenominator : '',
        distributionStartAmount: typeof emission.distributionStartAmount === 'string' ? emission.distributionStartAmount : '',
        trailingDistributionIntervalAmount: typeof emission.trailingDistributionIntervalAmount === 'string' ? emission.trailingDistributionIntervalAmount : '',
        startDecreasingOffset: typeof emission.startDecreasingOffset === 'string' ? emission.startDecreasingOffset : '',
        maxIntervalCount: typeof emission.maxIntervalCount === 'string' ? emission.maxIntervalCount : '',
        minValue: typeof emission.minValue === 'string' ? emission.minValue : ''
      }
    };
  }

  function parsePositiveInt(value) {
    if (value === '' || value === null || value === undefined) {
      return null;
    }
    const number = Number.parseInt(value, 10);
    if (!Number.isInteger(number) || number <= 0) {
      return null;
    }
    return number;
  }

  function parseNonNegativeInt(value) {
    if (value === '' || value === null || value === undefined) {
      return null;
    }
    const number = Number.parseInt(value, 10);
    if (!Number.isInteger(number) || number < 0) {
      return null;
    }
    return number;
  }

  function validateDistributionValues(values) {
    if (!values || typeof values !== 'object') {
      return { valid: false, message: 'Configure distribution settings.' };
    }

    const cadenceType = values.cadence && values.cadence.type;
    const allowedCadence = ['BlockBasedDistribution', 'TimeBasedDistribution', 'EpochBasedDistribution'];
    if (!allowedCadence.includes(cadenceType)) {
      return { valid: false, message: 'Select an emission cadence.' };
    }

    if (cadenceType === 'BlockBasedDistribution') {
      if (parsePositiveInt(values.cadence.intervalBlocks) === null) {
        return { valid: false, message: 'Enter blocks per emission.' };
      }
      if (values.cadence.startBlock && parseNonNegativeInt(values.cadence.startBlock) === null) {
        return { valid: false, message: 'Start block must be zero or a positive integer.' };
      }
    }
    if (cadenceType === 'TimeBasedDistribution') {
      if (parsePositiveInt(values.cadence.intervalSeconds) === null) {
        return { valid: false, message: 'Enter seconds per emission.' };
      }
      if (values.cadence.startTimestamp) {
        const timestamp = values.cadence.startTimestamp;
        const isoCandidate = typeof timestamp === 'string' ? timestamp.trim() : '';
        const parsed = Date.parse(isoCandidate);
        if (!isoCandidate || Number.isNaN(parsed)) {
          return { valid: false, message: 'Start timestamp must be ISO-8601 (e.g., 2025-01-01T00:00:00Z).' };
        }
      }
    }
    if (cadenceType === 'EpochBasedDistribution') {
      if (!values.cadence.epoch) {
        return { valid: false, message: 'Provide an epoch identifier.' };
      }
    }

    const functionType = values.emission && values.emission.type;
    const allowedFunction = ['FixedAmount', 'Random', 'StepDecreasingAmount'];
    if (!allowedFunction.includes(functionType)) {
      return { valid: false, message: 'Select an emission function.' };
    }

    if (functionType === 'FixedAmount') {
      if (normalizeTokenAmount(values.emission.amount) === null) {
        return { valid: false, message: 'Enter an emission amount.' };
      }
    }

    if (functionType === 'Random') {
      const min = normalizeTokenAmount(values.emission.min);
      const max = normalizeTokenAmount(values.emission.max);
      if (min === null || max === null) {
        return { valid: false, message: 'Enter minimum and maximum emission amounts.' };
      }
      try {
        if (BigInt(min) > BigInt(max)) {
          return { valid: false, message: 'Random min must be less than or equal to max.' };
        }
      } catch (error) {
        return { valid: false, message: 'Random bounds must be numeric.' };
      }
    }

    if (functionType === 'StepDecreasingAmount') {
      if (parsePositiveInt(values.emission.stepCount) === null) {
        return { valid: false, message: 'Enter a step count greater than zero.' };
      }
      if (parseNonNegativeInt(values.emission.decreasePerIntervalNumerator) === null) {
        return { valid: false, message: 'Enter a decrease numerator.' };
      }
      if (parsePositiveInt(values.emission.decreasePerIntervalDenominator) === null) {
        return { valid: false, message: 'Enter a decrease denominator greater than zero.' };
      }
      if (normalizeTokenAmount(values.emission.distributionStartAmount) === null) {
        return { valid: false, message: 'Enter a starting distribution amount.' };
      }
      if (normalizeTokenAmount(values.emission.trailingDistributionIntervalAmount) === null) {
        return { valid: false, message: 'Enter a trailing interval amount.' };
      }
      if (values.emission.startDecreasingOffset && parseNonNegativeInt(values.emission.startDecreasingOffset) === null) {
        return { valid: false, message: 'Start offset must be zero or a positive integer.' };
      }
      if (values.emission.maxIntervalCount && parsePositiveInt(values.emission.maxIntervalCount) === null) {
        return { valid: false, message: 'Max intervals must be greater than zero.' };
      }
      if (values.emission.minValue && parseNonNegativeInt(values.emission.minValue) === null) {
        return { valid: false, message: 'Minimum value must be zero or positive.' };
      }
    }

    return { valid: true, message: '' };
  }

  function buildRegistrationValidationPayload() {
    const wallet = wizardState.form.registration.wallet;
    const identity = wizardState.form.registration.identity;
    const method = wizardState.form.registration.method;

    const walletPayload = {};
    if ((wallet.mnemonic || '').trim()) {
      walletPayload.mnemonic = '__present__';
    }
    if ((wallet.privateKey || '').trim()) {
      walletPayload.privateKey = '__present__';
    }

    return {
      wallet: walletPayload,
      identity: { id: (identity.id || '').trim() },
      method,
      preflight: {
        mobile: { qrGenerated: Boolean(wizardState.form.registration.preflight.mobile.qrGenerated) },
        det: { jsonDisplayed: Boolean(wizardState.form.registration.preflight.det.jsonDisplayed) },
        self: { warningAcknowledged: Boolean(wizardState.form.registration.preflight.self.warningAcknowledged) }
      }
    };
  }

  function buildPermissionsValidationPayload() {
    const permissions = wizardState.form.permissions || {};
    const baseSupply = normalizeTokenAmount(permissions.baseSupply);
    if (baseSupply === null) {
      return null;
    }
    const payload = { baseSupply };
    if (permissions.useMaxSupply) {
      const maxSupply = normalizeTokenAmount(permissions.maxSupply);
      if (maxSupply === null) {
        return null;
      }
      payload.maxSupply = maxSupply;
    }
    return payload;
  }

  function buildDistributionValidationPayload() {
    const distributionRules = buildDistributionRulesForConfiguration();
    if (!distributionRules) {
      return null;
    }
    return { distributionRules };
  }

  function buildDistributionRulesForConfiguration() {
    const distribution = wizardState.form.distribution;
    if (!distribution) {
      return null;
    }
    const cadence = buildCadencePayload(distribution.cadence);
    const emission = buildEmissionPayload(distribution.emission);
    if (!cadence || !emission) {
      return null;
    }
    return {
      perpetual: [
        {
          id: 'primary',
          recipient: { type: 'EvonodesByParticipation' },
          cadence,
          emission
        }
      ],
      preProgrammed: []
    };
  }

  function buildCadencePayload(cadence) {
    if (!cadence || typeof cadence !== 'object') {
      return null;
    }
    switch (cadence.type) {
      case 'BlockBasedDistribution': {
        const intervalBlocks = parsePositiveInt(cadence.intervalBlocks);
        if (intervalBlocks === null) {
          return null;
        }
        const payload = { type: 'BlockBasedDistribution', intervalBlocks };
        const startBlock = parseNonNegativeInt(cadence.startBlock);
        if (startBlock !== null) {
          payload.startBlock = startBlock;
        }
        return payload;
      }
      case 'TimeBasedDistribution': {
        const intervalSeconds = parsePositiveInt(cadence.intervalSeconds);
        if (intervalSeconds === null) {
          return null;
        }
        const payload = { type: 'TimeBasedDistribution', intervalSeconds };
        if (cadence.startTimestamp) {
          payload.startTimestamp = cadence.startTimestamp;
        }
        return payload;
      }
      case 'EpochBasedDistribution':
        if (!cadence.epoch) {
          return null;
        }
        return { type: 'EpochBasedDistribution', epoch: cadence.epoch };
      default:
        return null;
    }
  }

  function buildEmissionPayload(emission) {
    if (!emission || typeof emission !== 'object') {
      return null;
    }
    switch (emission.type) {
      case 'FixedAmount': {
        const amount = normalizeTokenAmount(emission.amount);
        if (amount === null) {
          return null;
        }
        return { type: 'FixedAmount', amount };
      }
      case 'Random': {
        const min = normalizeTokenAmount(emission.min);
        const max = normalizeTokenAmount(emission.max);
        if (min === null || max === null) {
          return null;
        }
        try {
          if (BigInt(min) > BigInt(max)) {
            return null;
          }
        } catch (error) {
          return null;
        }
        return { type: 'Random', min, max };
      }
      case 'StepDecreasingAmount': {
        const stepCount = parsePositiveInt(emission.stepCount);
        const numerator = parseNonNegativeInt(emission.decreasePerIntervalNumerator);
        const denominator = parsePositiveInt(emission.decreasePerIntervalDenominator);
        const distributionStartAmount = normalizeTokenAmount(emission.distributionStartAmount);
        const trailingAmount = normalizeTokenAmount(emission.trailingDistributionIntervalAmount);
        if (stepCount === null || numerator === null || denominator === null || distributionStartAmount === null || trailingAmount === null) {
          return null;
        }
        const payload = {
          type: 'StepDecreasingAmount',
          stepCount,
          decreasePerIntervalNumerator: numerator,
          decreasePerIntervalDenominator: denominator,
          distributionStartAmount,
          trailingDistributionIntervalAmount: trailingAmount
        };
        const offset = parseNonNegativeInt(emission.startDecreasingOffset);
        if (offset !== null) {
          payload.startDecreasingOffset = offset;
        }
        const maxIntervalCount = parsePositiveInt(emission.maxIntervalCount);
        if (maxIntervalCount !== null) {
          payload.maxIntervalCount = maxIntervalCount;
        }
        const minValue = parseNonNegativeInt(emission.minValue);
        if (minValue !== null) {
          payload.minValue = minValue;
        }
        return payload;
      }
      default:
        return null;
    }
  }

  function cloneLocalizationsRecord(source) {
    if (!source || typeof source !== 'object') {
      return {};
    }
    const sorted = {};
    Object.keys(source)
      .sort()
      .slice(0, 1)
      .forEach((code) => {
        const value = source[code];
        if (!value || typeof value !== 'object') {
          return;
        }
        const singular = typeof value.singular_form === 'string'
          ? value.singular_form
          : typeof value.singular === 'string'
            ? value.singular
            : '';
        const plural = typeof value.plural_form === 'string'
          ? value.plural_form
          : typeof value.plural === 'string'
            ? value.plural
            : '';
        sorted[code] = {
          should_capitalize: Boolean(value.should_capitalize ?? value.shouldCapitalize),
          singular_form: singular,
          plural_form: plural
        };
      });
    return sorted;
  }

  function deriveTokenDisplayName(name) {
    const trimmed = (name || '').trim();
    return trimmed || 'Token';
  }

  function deriveTokenSymbol(name) {
    const upper = (name || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (upper.length >= 3) {
      return upper.slice(0, 6);
    }
    if (upper.length > 0) {
      return (upper + 'XXX').slice(0, 3);
    }
    return 'TKN';
  }

  function buildMarketplaceRules(tradeMode) {
    const normalized = ['permissionless', 'approvalRequired', 'closed'].includes(tradeMode)
      ? tradeMode
      : 'permissionless';
    return {
      tradeMode: normalized,
      allowSecondaryMarkets: normalized !== 'closed',
      allowAtomicSwaps: normalized === 'permissionless'
    };
  }

  function createChangeRule(isEnabled) {
    const primaryActor = { type: 'identity', id: 'wizard-admin' };
    const secondaryActor = { type: 'group', id: 'governance-council' };
    if (isEnabled) {
      return {
        requiredApprovals: 1,
        actors: [primaryActor]
      };
    }
    return {
      requiredApprovals: 2,
      actors: [primaryActor, secondaryActor]
    };
  }

  function buildAdvancedConfiguration() {
    const permissions = wizardState.form.permissions || {};
    const advanced = wizardState.form.advanced || {};
    const distributionRules = buildDistributionRulesForConfiguration();
    const baseSupply = normalizeTokenAmount(permissions.baseSupply);
    if (!distributionRules || baseSupply === null) {
      return null;
    }
    let maxSupply = null;
    if (permissions.useMaxSupply) {
      maxSupply = normalizeTokenAmount(permissions.maxSupply);
      if (maxSupply === null) {
        return null;
      }
    }

    const decimals = Number.isInteger(permissions.decimals) ? permissions.decimals : 2;
    const keepsHistory = normalizeKeepsHistory(permissions.keepsHistory);
    const changeControl = normalizeChangeControl(advanced.changeControl);
    const tradeMode = typeof advanced.tradeMode === 'string' ? advanced.tradeMode : 'permissionless';

    const adminRule = createChangeRule(changeControl.admin);
    const freezeRule = createChangeRule(changeControl.freeze);
    const unfreezeRule = createChangeRule(changeControl.unfreeze);
    const destroyRule = createChangeRule(changeControl.destroyFrozen);
    const emergencyRule = createChangeRule(changeControl.emergency);

    return {
      conventions: {
        tokenDisplayName: deriveTokenDisplayName(wizardState.form.tokenName),
        tokenSymbol: deriveTokenSymbol(wizardState.form.tokenName),
        decimals,
        localizations: cloneLocalizationsRecord(wizardState.form.naming.conventions.localizations)
      },
      conventionsChangeRules: adminRule,
      baseSupply,
      ...(maxSupply ? { maxSupply } : {}),
      keepsHistory,
      startAsPaused: Boolean(permissions.startAsPaused),
      allowTransferToFrozenBalance: Boolean(permissions.allowTransferToFrozenBalance),
      maxSupplyChangeRules: adminRule,
      distributionRules,
      marketplaceRules: buildMarketplaceRules(tradeMode),
      manualMintingRules: adminRule,
      manualBurningRules: adminRule,
      freezeRules: freezeRule,
      unfreezeRules: unfreezeRule,
      destroyFrozenFundsRules: destroyRule,
      emergencyActionRules: emergencyRule,
      mainControlGroup: {
        contractId: 'control-group-primary',
        position: changeControl.admin ? 'primary' : 'observer'
      },
      mainControlGroupCanBeModified: {
        allowAnyone: !changeControl.admin,
        actors: [{ type: 'identity', id: 'wizard-admin' }]
      },
      description: 'Configuration compiled via wizard.'
    };
  }

  function cancelPendingValidation(stepId) {
    if (validationTimers[stepId]) {
      clearTimeout(validationTimers[stepId]);
      delete validationTimers[stepId];
    }
    delete validationFingerprints[stepId];
  }

  function computeActiveScreens() {
    const skipped = [];
    const active = screenDefinitions.filter((definition) => {
      const skip = definition.shouldSkip(wizardState);
      const include = (!definition.isAdvanced || developerMode) && !skip;
      if (!include && developerMode && (definition.isAdvanced || skip)) {
        skipped.push(definition.id);
      }
      return include;
    });

    if (developerMode) {
      const signature = skipped.join('|');
      if (signature !== lastSkippedSignature) {
        lastSkippedSignature = signature;
        console.info('[Dash Token Wizard][dev] Skipped screens:', skipped);
      }
    }

    return active;
  }

  function refreshFlow({ initial = false, suppressFocus = false } = {}) {
    const previousId = currentScreenId;
    activeScreens = computeActiveScreens();

    if (!activeScreens.some((definition) => definition.id === previousId)) {
      currentScreenId = activeScreens.length ? activeScreens[0].id : previousId;
    }

    currentScreenId = resolveStepTargetId(currentScreenId);
    showScreen(currentScreenId, { suppressFocus: initial || suppressFocus });
  }

  function goToNextScreen(fromId) {
    const step = wizardState.steps[fromId];
    if (!step || step.validity !== 'valid') {
      return;
    }
    const currentIndex = getStepIndex(fromId);
    if (currentIndex === -1 || currentIndex >= STEP_SEQUENCE.length - 1) {
      return;
    }
    const targetId = STEP_SEQUENCE[currentIndex + 1];
    showScreen(targetId);
  }

  function goToPreviousScreen(fromId) {
    const currentIndex = getStepIndex(fromId);
    if (currentIndex <= 0) {
      return;
    }
    const targetId = STEP_SEQUENCE[currentIndex - 1];
    showScreen(targetId);
  }

  function resolveStepTargetId(desiredStepId) {
    const defaultStep = STEP_SEQUENCE[0];
    let stepId = STEP_SEQUENCE.includes(desiredStepId) ? desiredStepId : defaultStep;

    const firstInvalid = getFirstInvalidStepId();
    const desiredIndex = getStepIndex(stepId);
    const maxAccessibleIndex = Math.min(
      STEP_SEQUENCE.length - 1,
      Math.max(-1, wizardState.furthestValidIndex) + 1
    );

    if (firstInvalid) {
      const firstInvalidIndex = getStepIndex(firstInvalid);
      if (desiredIndex > firstInvalidIndex) {
        stepId = firstInvalid;
      }
    }

    let resolvedIndex = getStepIndex(stepId);
    if (resolvedIndex === -1) {
      resolvedIndex = 0;
    }

    if (resolvedIndex > maxAccessibleIndex) {
      resolvedIndex = maxAccessibleIndex;
    }

    return STEP_SEQUENCE[resolvedIndex] || defaultStep;
  }

  function getFirstInvalidStepId() {
    for (let index = 0; index < STEP_SEQUENCE.length; index += 1) {
      const id = STEP_SEQUENCE[index];
      const step = wizardState.steps[id];
      if (!step || step.validity !== 'valid') {
        return id;
      }
    }
    return null;
  }

  function updateFurthestValidIndex() {
    wizardState.furthestValidIndex = computeFurthestValidIndexFromSteps(wizardState.steps);
  }

  function announce(message) {
    if (!message) return;
    globalLiveRegion.textContent = '';
    requestAnimationFrame(() => {
      globalLiveRegion.textContent = message;
    });
  }

  function createTokenNamePattern() {
    try {
      return new RegExp('^[\\p{L}\\p{N}_\\-\\s\\p{Extended_Pictographic}]+$', 'u');
    } catch (error) {
      console.warn('Unicode property escapes not supported, falling back to basic pattern. Emoji may be filtered.');
      return /^[A-Za-z0-9_\-\s]+$/;
    }
  }

  function slugifyTokenName(name) {
    const slug = name
      .trim()
      .toLowerCase()
      .replace(/[\s_]+/g, '-')
      .replace(/[^a-z0-9\-]+/g, '')
      .replace(/-{2,}/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 64);

    if (slug) {
      return slug;
    }

    const fallback = name
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9\-]+/g, '');

    return fallback || `token-${Date.now()}`;
  }

  function registrationStubFor(method) {
    switch (method) {
      case 'mobile':
        return { channel: 'qr', steps: ['chunk-payload', 'scan-sequence'], status: 'draft' };
      case 'det':
        return { channel: 'json', tooling: 'det', status: 'export-ready' };
      case 'self':
        return { channel: 'library', caution: 'not_recommended', status: 'manual' };
      default:
        return { channel: 'unknown', status: 'pending-selection' };
    }
  }

  function getRegistrationPayload() {
    const rawName = wizardState.form.tokenName || '';
    const tokenName = rawName.trim() || 'Unnamed Token';
    const registrationMethod = wizardState.form.registration.method || 'mobile';
    const base = {
      tokenName,
      tokenId: slugifyTokenName(tokenName),
      registration: {
        method: registrationMethod,
        details: registrationStubFor(registrationMethod)
      }
    };
    if (registrationMethod !== 'det') {
      base.registration.requestedAt = new Date().toISOString();
    }
    return base;
  }

  function chunkPayloadIntoQRCodes(str, maxCharsPerQR = 800) {
    const output = [];
    for (let i = 0; i < str.length; i += maxCharsPerQR) {
      output.push(str.slice(i, i + maxCharsPerQR));
    }
    return output;
  }

  window.getRegistrationPayload = getRegistrationPayload;
  window.chunkPayloadIntoQRCodes = chunkPayloadIntoQRCodes;
})();

/*!
 * TinyQR v0.1.0
 * Lightweight QR preview helper for demo purposes (MIT License).
 * This renderer mimics QR placement for prototyping and does not guarantee scanability.
 */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TinyQR = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function TinyQR(options) {
    if (!options || !options.element) {
      throw new Error('TinyQR requires a target canvas element.');
    }
    this.canvas = options.element;
    this.size = options.size || 160;
    this.background = options.background || '#ffffff';
    this.foreground = options.foreground || '#1a1f2c';
  }

  TinyQR.prototype.render = function (value) {
    if (typeof value !== 'string') {
      value = String(value ?? '');
    }
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    const modules = 33;
    const cellSize = this.size / modules;
    this.canvas.width = this.size;
    this.canvas.height = this.size;

    ctx.fillStyle = this.background;
    ctx.fillRect(0, 0, this.size, this.size);

    const matrix = buildMatrix(value, modules);

    ctx.fillStyle = this.foreground;
    matrix.forEach((row, y) => {
      row.forEach((isDark, x) => {
        if (isDark) {
          ctx.fillRect(Math.round(x * cellSize), Math.round(y * cellSize), Math.ceil(cellSize), Math.ceil(cellSize));
        }
      });
    });

    drawFinderPatterns(ctx, cellSize, modules, this.foreground, this.background);
  };

  function buildMatrix(value, size) {
    const matrix = Array.from({ length: size }, () => Array.from({ length: size }, () => false));
    const seeds = hashSeeds(value);
    const length = value.length || 1;

    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const index = (y * size + x) % length;
        const charCode = value.charCodeAt(index) || 0;
        const seed = seeds[(x + y) % seeds.length];
        const bit = ((seed >> ((x * 7 + y * 11) % 24)) ^ charCode) & 1;
        matrix[y][x] = Boolean(bit);
      }
    }

    imposeFinderPattern(matrix, 0, 0);
    imposeFinderPattern(matrix, 0, size - 7);
    imposeFinderPattern(matrix, size - 7, 0);
    return matrix;
  }

  function hashSeeds(value) {
    const seeds = new Uint32Array([0x811c9dc5, 0xabcdef01, 0x12345678, 0xdeadbeef]);
    for (let i = 0; i < value.length; i += 1) {
      const code = value.charCodeAt(i);
      for (let j = 0; j < seeds.length; j += 1) {
        seeds[j] ^= code + j;
        seeds[j] = Math.imul(seeds[j] ^ (seeds[j] >>> 16), 0x45d9f3b);
      }
    }
    return Array.from(seeds, (seed) => seed >>> 1);
  }

  function imposeFinderPattern(matrix, startY, startX) {
    for (let y = 0; y < 7; y += 1) {
      for (let x = 0; x < 7; x += 1) {
        const border = y === 0 || y === 6 || x === 0 || x === 6;
        const inner = y >= 2 && y <= 4 && x >= 2 && x <= 4;
        matrix[startY + y][startX + x] = border || inner;
      }
    }
  }

  function drawFinderPatterns(ctx, cellSize, modules, foreground, background) {
    ctx.fillStyle = background;
    const locations = [
      { x: 0, y: 0 },
      { x: 0, y: modules - 7 },
      { x: modules - 7, y: 0 }
    ];

    locations.forEach(({ x, y }) => {
      ctx.fillRect(Math.round(x * cellSize), Math.round(y * cellSize), Math.ceil(7 * cellSize), Math.ceil(7 * cellSize));
      ctx.fillStyle = foreground;
      ctx.fillRect(Math.round((x + 1) * cellSize), Math.round((y + 1) * cellSize), Math.ceil(5 * cellSize), Math.ceil(5 * cellSize));
      ctx.fillStyle = background;
      ctx.fillRect(Math.round((x + 2) * cellSize), Math.round((y + 2) * cellSize), Math.ceil(3 * cellSize), Math.ceil(3 * cellSize));
      ctx.fillStyle = foreground;
      ctx.fillRect(Math.round((x + 3) * cellSize), Math.round((y + 3) * cellSize), Math.ceil(cellSize), Math.ceil(cellSize));
      ctx.fillStyle = background;
    });
  }

  return {
    create(options) {
      return new TinyQR(options);
    }
  };
});
