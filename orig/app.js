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

  function createDefaultWizardState() {
    const steps = STEP_SEQUENCE.reduce((accumulator, id) => {
      accumulator[id] = { id, validity: 'unknown', touched: false };
      return accumulator;
    }, {});

    return {
      active: 'naming',
      furthestValidIndex: -1,
      steps,
      form: {
        tokenName: '',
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
          method: '',
          preflight: {
            mobile: { qrPrepared: false },
            det: { jsonPreviewed: false },
            self: { warningAcknowledged: false }
          }
        }
      }
    };
  }

  const wizardState = loadState();
  const tokenNamePattern = createTokenNamePattern();

  const wizardElement = document.getElementById('wizard');
  const globalLiveRegion = document.getElementById('global-live-region');
  const progressItems = Array.from(document.querySelectorAll('.wizard-path__item'));

  const namingForm = document.getElementById('naming-form');
  const permissionsForm = document.getElementById('permissions-form');
  const distributionForm = document.getElementById('distribution-form');
  const advancedForm = document.getElementById('advanced-form');
  const registrationForm = document.getElementById('registration-form');

  const tokenNameInput = document.getElementById('token-name');
  const tokenNameMessage = document.getElementById('token-name-message');
  const namingNextButton = document.getElementById('naming-next');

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

  const registrationOptions = document.querySelector('.wizard-options');
  const registrationMessage = document.getElementById('registration-message');
  const registrationNextButton = document.getElementById('registration-next');
  const qrPreview = document.getElementById('qr-preview');
  const qrPreviewContent = document.getElementById('qr-preview-content');
  const qrPreviewButton = document.getElementById('qr-preview-button');
  const jsonPreview = document.getElementById('json-preview');
  const jsonPreviewContent = document.getElementById('json-preview-content');
  const jsonCopyButton = document.getElementById('json-copy-button');
  const identityWarning = document.getElementById('identity-warning');
  const themeControls = Array.from(document.querySelectorAll('input[name="ui-theme"]'));
  let jsonShowButton = null;
  let identityPreflightContainer = null;
  let identityRiskCheckbox = null;
  let identityProceedButton = null;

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

  if (jsonPreview && jsonCopyButton) {
    const header = jsonCopyButton.parentElement;
    if (header) {
      jsonShowButton = document.createElement('button');
      jsonShowButton.type = 'button';
      jsonShowButton.id = 'json-show-button';
      jsonShowButton.className = 'wizard-button wizard-button--secondary wizard-button--ghost';
      jsonShowButton.textContent = 'Show JSON';
      header.insertBefore(jsonShowButton, jsonCopyButton);
    }
  }

  if (identityWarning && registrationForm) {
    identityPreflightContainer = document.createElement('div');
    identityPreflightContainer.className = 'identity-preflight';
    identityPreflightContainer.hidden = true;

    identityRiskCheckbox = document.createElement('input');
    identityRiskCheckbox.type = 'checkbox';
    identityRiskCheckbox.id = 'identity-risk-checkbox';

    const identityRiskLabel = document.createElement('label');
    identityRiskLabel.setAttribute('for', 'identity-risk-checkbox');
    identityRiskLabel.textContent = 'I understand the risks';

    identityProceedButton = document.createElement('button');
    identityProceedButton.type = 'button';
    identityProceedButton.className = 'wizard-button wizard-button--secondary';
    identityProceedButton.textContent = 'Proceed';

    identityPreflightContainer.appendChild(identityRiskCheckbox);
    identityPreflightContainer.appendChild(identityRiskLabel);
    identityPreflightContainer.appendChild(identityProceedButton);

    identityWarning.insertAdjacentElement('afterend', identityPreflightContainer);
  }

  syncRegistrationPreflightUI();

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
      element: document.getElementById('screen-naming')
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

  initialiseUI();

  tokenNameInput.addEventListener('input', handleNamingInput);
  tokenNameInput.addEventListener('blur', () => evaluateNaming({ touched: true }));
  if (registrationOptions) {
    registrationOptions.addEventListener('change', handleRegistrationSelection);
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
    if (stepId === 'naming') {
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
      if (hasCanvas) {
        wizardState.form.registration.preflight.mobile.qrPrepared = true;
        evaluateRegistration({ touched: true });
        syncRegistrationPreflightUI();
      }
    });
  }
  if (jsonShowButton) {
    jsonShowButton.addEventListener('click', () => {
      if (wizardState.form.registration.method !== 'det') {
        return;
      }
      renderJsonPreview();
      wizardState.form.registration.preflight.det.jsonPreviewed = true;
      evaluateRegistration({ touched: true });
      syncRegistrationPreflightUI();
    });
  }
  if (jsonCopyButton) {
    jsonCopyButton.addEventListener('click', copyJsonPayload);
  }
  if (identityProceedButton) {
    identityProceedButton.addEventListener('click', () => {
      if (wizardState.form.registration.method !== 'identity') {
        return;
      }
      if (!identityRiskCheckbox || !identityRiskCheckbox.checked) {
        registrationMessage.textContent = 'Tick “I understand the risks” before proceeding.';
        return;
      }
      wizardState.form.registration.preflight.self.warningAcknowledged = true;
      evaluateRegistration({ touched: true });
      syncRegistrationPreflightUI();
      identityRiskCheckbox.disabled = true;
      identityProceedButton.disabled = true;
    });
  }
  document.addEventListener('keydown', handleEscapeShortcut);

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
    tokenNameInput.value = wizardState.form.tokenName || '';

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

  function handleNamingInput() {
    const touched = tokenNameInput.value.length > 0 || wizardState.steps.naming.touched;
    const validation = evaluateNaming({ touched });
    if (validation.valid) {
      const method = wizardState.form.registration.method;
      if (method === 'mobile' && wizardState.form.registration.preflight.mobile.qrPrepared) {
        renderQRPreview();
      } else if (method === 'det' && wizardState.form.registration.preflight.det.jsonPreviewed) {
        renderJsonPreview();
      }
    }
  }

  function evaluateNaming({ touched = false, silent = false } = {}) {
    const rawValue = tokenNameInput.value;
    const validation = validateTokenName(rawValue);
    if (touched || !silent) {
      tokenNameMessage.textContent = validation.valid ? '' : validation.message;
    } else {
      tokenNameMessage.textContent = '';
    }
    namingNextButton.disabled = !validation.valid;
    wizardState.form.tokenName = rawValue;
    updateStepStatusFromValidation('naming', validation, touched);
    scheduleServerValidation('naming', () => {
      const trimmed = rawValue.trim();
      return trimmed.length ? { tokenName: trimmed } : null;
    });
    persistState();
    return validation;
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
    if (!event.target || !event.target.matches('input[type="radio"]')) {
      return;
    }
    const nextValue = event.target.value;
    wizardState.form.registration.method = nextValue;
    syncRegistrationSelection();
    syncRegistrationPreflightUI();
    evaluateRegistration({ touched: true });
    updateRegistrationPreviewVisibility();
    refreshFlow({ suppressFocus: true });
  }

  function evaluateRegistration({ touched = false } = {}) {
    const method = wizardState.form.registration.method;
    let message = 'Select a registration method.';
    let valid = false;

    if (method === 'mobile') {
      valid = Boolean(wizardState.form.registration.preflight.mobile.qrPrepared);
      if (!valid) {
        message = 'Generate the QR preview before continuing.';
      }
    } else if (method === 'det') {
      valid = Boolean(wizardState.form.registration.preflight.det.jsonPreviewed);
      if (!valid) {
        message = 'Show the JSON preview before continuing.';
      }
    } else if (method === 'identity') {
      valid = Boolean(wizardState.form.registration.preflight.self.warningAcknowledged);
      if (!valid) {
        message = 'Acknowledge the risks and click Proceed before continuing.';
      }
    }

    const result = valid ? { valid: true, message: '' } : { valid: false, message };
    const shouldShowMessage = result.valid ? false : touched;
    registrationMessage.textContent = result.valid ? '' : shouldShowMessage ? result.message : '';
    registrationNextButton.disabled = !result.valid;
    updateStepStatusFromValidation('registration', result, touched);
    syncRegistrationPreflightUI();
    persistState();
    return result;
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
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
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
        localStorage.setItem(THEME_STORAGE_KEY, theme);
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
    const method = wizardState.form.registration.method;
    if (identityPreflightContainer) {
      const acknowledged = wizardState.form.registration.preflight.self.warningAcknowledged;
      identityPreflightContainer.hidden = method !== 'identity';
      if (identityRiskCheckbox) {
        if (method !== 'identity' && !acknowledged) {
          identityRiskCheckbox.checked = false;
        } else {
          identityRiskCheckbox.checked = acknowledged;
        }
        identityRiskCheckbox.disabled = acknowledged && method === 'identity';
      }
      if (identityProceedButton) {
        identityProceedButton.disabled = acknowledged || method !== 'identity';
      }
    }
    if (jsonShowButton) {
      jsonShowButton.disabled = method !== 'det';
    }
  }

  function handleRegistrationNext() {
    const payload = getRegistrationPayload();
    console.info('Registration payload preview', payload);
    announce('Registration payload is ready. Check console for details.');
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
    const optionLabels = document.querySelectorAll('.wizard-option');
    optionLabels.forEach((label) => {
      const input = label.querySelector('input');
      const isSelected = input.value === selectedValue;
      input.checked = isSelected;
      label.classList.toggle('wizard-option--selected', isSelected);
    });
  }

  function updateRegistrationPreviewVisibility() {
    const method = wizardState.form.registration.method;
    const showMobile = method === 'mobile';
    const showJson = method === 'det';
    const showIdentityWarning = method === 'identity';

    qrPreview.toggleAttribute('hidden', !showMobile);
    if (showMobile) {
      if (wizardState.form.registration.preflight.mobile.qrPrepared) {
        requestAnimationFrame(renderQRPreview);
      } else {
        qrPreviewContent.innerHTML = '';
      }
    } else {
      qrPreviewContent.innerHTML = '';
    }

    jsonPreview.toggleAttribute('hidden', !showJson);
    if (showJson) {
      if (wizardState.form.registration.preflight.det.jsonPreviewed) {
        renderJsonPreview();
      } else {
        jsonPreviewContent.textContent = '';
      }
    } else {
      jsonPreviewContent.textContent = '';
    }

    identityWarning.toggleAttribute('hidden', !showIdentityWarning);
    syncRegistrationPreflightUI();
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
    let text = '';
    if (status === 'valid') {
      text = 'Valid';
    } else if (status === 'invalid') {
      text = 'Invalid';
    }
    if (element.textContent !== text) {
      element.textContent = text;
    }
    element.dataset.status = status;
    element.classList.remove('wizard-path__pill--valid', 'wizard-path__pill--invalid', 'wizard-path__pill--visible');
    if (status === 'valid') {
      element.classList.add('wizard-path__pill--valid', 'wizard-path__pill--visible');
      element.setAttribute('aria-label', `${STEP_LABELS[stepId] || stepId} step status: Valid`);
      element.setAttribute('aria-hidden', 'false');
    } else if (status === 'invalid') {
      element.classList.add('wizard-path__pill--invalid', 'wizard-path__pill--visible');
      element.setAttribute('aria-label', `${STEP_LABELS[stepId] || stepId} step status: Invalid`);
      element.setAttribute('aria-hidden', 'false');
    } else {
      element.removeAttribute('aria-label');
      element.setAttribute('aria-hidden', 'true');
    }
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
      const stored = localStorage.getItem(STATE_STORAGE_KEY);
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

        if (form.registration && typeof form.registration === 'object') {
          if (typeof form.registration.method === 'string') {
            state.form.registration.method = form.registration.method;
          }
          const preflight = form.registration.preflight;
          if (preflight && typeof preflight === 'object') {
            state.form.registration.preflight = {
              mobile: {
                qrPrepared: Boolean(preflight.mobile && preflight.mobile.qrPrepared)
              },
              det: {
                jsonPreviewed: Boolean(preflight.det && preflight.det.jsonPreviewed)
              },
              self: {
                warningAcknowledged: Boolean(preflight.self && preflight.self.warningAcknowledged)
              }
            };
          }
        } else if (typeof parsed.registrationMethod === 'string') {
          state.form.registration.method = parsed.registrationMethod;
        }
      }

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
            method: wizardState.form.registration.method,
            preflight: {
              mobile: { qrPrepared: Boolean(wizardState.form.registration.preflight.mobile.qrPrepared) },
              det: { jsonPreviewed: Boolean(wizardState.form.registration.preflight.det.jsonPreviewed) },
              self: { warningAcknowledged: Boolean(wizardState.form.registration.preflight.self.warningAcknowledged) }
            }
          }
        }
      };
      localStorage.setItem(STATE_STORAGE_KEY, JSON.stringify(snapshot));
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

  function applyServerValidation(stepId, result) {
    const validity = result.validity === 'valid' ? 'valid' : result.validity === 'invalid' ? 'invalid' : null;
    if (!validity) {
      return;
    }

    updateStepState(stepId, { validity, touched: true });

    const reason = Array.isArray(result.reasons) && result.reasons.length ? result.reasons[0] : '';

    switch (stepId) {
      case 'naming':
        if (validity === 'valid') {
          tokenNameMessage.textContent = '';
          namingNextButton.disabled = false;
        } else {
          tokenNameMessage.textContent = reason || 'Please enter a token name (2–64 characters).';
          namingNextButton.disabled = true;
        }
        break;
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
        localizations: []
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
      case 'identity':
        return { channel: 'library', caution: 'not_recommended', status: 'manual' };
      default:
        return { channel: 'unknown', status: 'pending-selection' };
    }
  }

  function getRegistrationPayload() {
    const rawName = wizardState.form.tokenName || '';
    const tokenName = rawName.trim() || 'Unnamed Token';
    const registrationMethod = wizardState.form.registration.method || 'mobile';
    return {
      tokenName,
      tokenId: slugifyTokenName(tokenName),
      registration: {
        method: registrationMethod,
        requestedAt: new Date().toISOString(),
        details: registrationStubFor(registrationMethod)
      }
    };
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
