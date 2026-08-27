import {DefaultKeybinds} from './defaults/DefaultKeybinds.mjs';
import {EnvUtils} from '../utils/EnvUtils.mjs';
import {StringUtils} from '../utils/StringUtils.mjs';
import {Utils} from '../utils/Utils.mjs';
import {WebUtils} from '../utils/WebUtils.mjs';
import {DefaultOptions} from './defaults/DefaultOptions.mjs';
import {Localize} from '../modules/Localize.mjs';
import {OptionsStore} from './OptionsStore.mjs';
import {resetSearch, searchWithQuery, initsearch} from '../utils/SearchUtils.mjs';
import {ClickActions} from './defaults/ClickActions.mjs';
import {VisChangeActions} from './defaults/VisChangeActions.mjs';
import {MiniplayerPositions} from './defaults/MiniplayerPositions.mjs';
import {DefaultSubtitlesSettings} from './defaults/DefaultSubtitlesSettings.mjs';
import {DaltonizerTypes} from './defaults/DaltonizerTypes.mjs';
import {DefaultToolSettings} from './defaults/ToolSettings.mjs';
import {DefaultQualities} from './defaults/DefaultQualities.mjs';
import {ColorThemes} from './defaults/ColorThemes.mjs';
let Options = {};
const analyzeVideos = document.getElementById('analyzevideos');
const diagnosticsEnabled = document.getElementById('diagnosticsenabled');
const playStreamURLs = document.getElementById('playstreamurls');
const playMP4URLs = document.getElementById('playmp4urls');
const telegramVideos = document.getElementById('telegramvideos');
const aggressiveMode = document.getElementById('aggressivemode');
const speedAcceleration = document.getElementById('speedacceleration');
const showWhenAggressiveMode = document.getElementById('showWhenAggressiveMode');
const godMode = document.getElementById('godmode');
const godModeBuffer = document.getElementById('godmodebuffer');
const showWhenGodMode = document.getElementById('showWhenGodMode');
const downloadAll = document.getElementById('downloadall');
const keybindsList = document.getElementById('keybindslist');
const autoEnableURLSInput = document.getElementById('autoEnableURLs');
const autoSub = document.getElementById('autosub');
const maxSpeed = document.getElementById('maxspeed');
const maxSize = document.getElementById('maxsize');
const seekStepSize = document.getElementById('seekstepsize');
const autoplayYoutube = document.getElementById('autoplayyt');
const neverDetectYT = document.getElementById('neverdetectyt');
const autoplayNext = document.getElementById('autoplaynext');
const qualityMenu = document.getElementById('quality');
const importButton = document.getElementById('import');
const exportButton = document.getElementById('export');
const clickAction = document.getElementById('clickaction');
const dblclickAction = document.getElementById('dblclickaction');
const tplclickAction = document.getElementById('tplclickaction');
const visChangeAction = document.getElementById('vischangeaction');
const customSourcePatterns = document.getElementById('customSourcePatterns');
const showWhenMiniSelected = document.getElementById('showWhenMiniSelected');
const storeProgress = document.getElementById('storeprogress');
const miniSize = document.getElementById('minisize');
const miniPos = document.getElementById('minipos');
const daltonizerType = document.getElementById('daltonizerType');
const daltonizerStrength = document.getElementById('daltonizerStrength');
const previewEnabled = document.getElementById('previewenabled');
const replaceDelay = document.getElementById('replacedelay');
const colorTheme = document.getElementById('colortheme');
const ytPlayerID = document.getElementById('ytplayerid');
const optionsSearchBar = document.getElementById('searchbar');
const optionsResetButton = document.getElementById('resetsearch');
// const ytclient = document.getElementById('ytclient');
const maxdownloaders = document.getElementById('maxdownloaders');
const mobileMode = document.getElementById('mobilemode');
const alwaysOn = document.getElementById('alwayson');
const torrentMode = document.getElementById('torrentmode');
const swipeSeekDuration = document.getElementById('swipseekduration');
const mobileSwipeOptions = document.getElementById('mobile-swipe-options');
autoEnableURLSInput.setAttribute('autocapitalize', 'off');
autoEnableURLSInput.setAttribute('autocomplete', 'off');
autoEnableURLSInput.setAttribute('autocorrect', 'off');
autoEnableURLSInput.setAttribute('spellcheck', false);
autoEnableURLSInput.placeholder = 'https://example.com/movie/\n~^https:\\/\\/example\\.com\\/(movie|othermovie)\\/';
customSourcePatterns.setAttribute('autocapitalize', 'off');
customSourcePatterns.setAttribute('autocomplete', 'off');
customSourcePatterns.setAttribute('autocorrect', 'off');
customSourcePatterns.setAttribute('spellcheck', false);
customSourcePatterns.placeholder = '# This is a comment. Use the following format.\n[file extension] /[regex]/[flags]';
// Initialize store and then load page controls
OptionsStore.init().then(() => loadOptions(OptionsStore.get()));
if (!EnvUtils.isExtension()) {
  analyzeVideos.disabled = true;
  playStreamURLs.disabled = true;
  playMP4URLs.disabled = true;
  aggressiveMode.disabled = true;
  speedAcceleration.disabled = true;
  autoSub.disabled = true;
  autoplayYoutube.disabled = true;
  neverDetectYT.disabled = true;
  autoEnableURLSInput.disabled = true;
  customSourcePatterns.disabled = true;
  miniSize.disabled = true;
  // ytclient.disabled = true;
  autoplayNext.disabled = true;
  telegramVideos.disabled = true;
}
if (EnvUtils.isSafari()) {
  daltonizerType.disabled = true;
  daltonizerStrength.disabled = true;
}
async function loadOptions(newOptions) {
  newOptions = newOptions || OptionsStore.get();
  Options = newOptions;
  downloadAll.checked = !!Options.downloadAll;
  analyzeVideos.checked = !!Options.analyzeVideos;
  diagnosticsEnabled.checked = Options.diagnosticsEnabled !== false;
  playStreamURLs.checked = !!Options.playStreamURLs;
  playMP4URLs.checked = !!Options.playMP4URLs;
  telegramVideos.checked = !!Options.telegramVideos;
  aggressiveMode.checked = !!Options.aggressiveMode;
  speedAcceleration.checked = !!Options.speedAcceleration;
  if (Options.aggressiveMode) {
    showWhenAggressiveMode.style.display = '';
  } else {
    showWhenAggressiveMode.style.display = 'none';
  }
  godMode.checked = !!Options.godMode;
  if (Options.godMode) {
    showWhenGodMode.style.display = '';
  } else {
    showWhenGodMode.style.display = 'none';
  }
  setSelectMenuValue(godModeBuffer, String(Options.godModeBuffer || 3));
  previewEnabled.checked = !!Options.previewEnabled;
  autoSub.checked = !!Options.autoEnableBestSubtitles;
  autoplayYoutube.checked = !!Options.autoplayYoutube;
  neverDetectYT.checked = !!Options.neverDetectYT;
  autoplayNext.checked = !!Options.autoplayNext;
  maxSpeed.value = StringUtils.getSpeedString(Options.maxSpeed, true);
  maxSize.value = StringUtils.getSizeString(Options.maxVideoSize);
  seekStepSize.value = Math.round(Options.seekStepSize * 100) / 100;
  customSourcePatterns.value = Options.customSourcePatterns || '';
  miniSize.value = Options.miniSize;
  storeProgress.checked = !!Options.storeProgress;
  replaceDelay.value = Options.replaceDelay;
  maxdownloaders.value = Options.maximumDownloaders;
  ytPlayerID.value = Options.youtubePlayerID;
  mobileMode.checked = !!Options.mobileMode;
  alwaysOn.checked = !!Options.alwaysOn;
  torrentMode.checked = !!Options.torrentMode;
  swipeSeekDuration.value = Options.mobileSwipeSeekDuration || 10;
  if (Options.mobileMode) {
    mobileSwipeOptions.style.display = '';
    document.body.classList.add('mobile-mode');
  } else {
    mobileSwipeOptions.style.display = 'none';
    document.body.classList.remove('mobile-mode');
  }
  setSelectMenuValue(daltonizerType, Options.videoDaltonizerType);
  setSelectMenuValue(clickAction, Options.singleClickAction);
  setSelectMenuValue(dblclickAction, Options.doubleClickAction);
  setSelectMenuValue(tplclickAction, Options.tripleClickAction);
  setSelectMenuValue(visChangeAction, Options.visChangeAction);
  setSelectMenuValue(colorTheme, Options.colorTheme);
  setSelectMenuValue(miniPos, Options.miniPos);
  setSelectMenuValue(qualityMenu, Options.defaultQuality);
  // setSelectMenuValue(ytclient, Options.defaultYoutubeClient);
  document.body.dataset.theme = Options.colorTheme;
  if (Options.visChangeAction === VisChangeActions.MINI_PLAYER) {
    showWhenMiniSelected.style.display = '';
  } else {
    showWhenMiniSelected.style.display = 'none';
  }
  if (Options.videoDaltonizerType === DaltonizerTypes.NONE) {
    daltonizerStrength.style.display = 'none';
  } else {
    daltonizerStrength.style.display = '';
  }
  if (Options.keybinds) {
    keybindsList.replaceChildren();
    for (const keybind in Options.keybinds) {
      if (Object.hasOwn(Options.keybinds, keybind)) {
        createKeybindElement(keybind);
      }
    }
  }
  document.querySelectorAll('.video-option').forEach((option) => {
    const numberInput = option.querySelector('input.number');
    const rangeInput = option.querySelector('input.range');
    const unit = option.dataset.unit || '%';
    const unitMultiplier = parseInt(option.dataset.multiplier || 100);
    const optionKey = option.dataset.option;
    const val = Math.round(Options[optionKey] * unitMultiplier);
    rangeInput.value = val;
    numberInput.value = val + unit;
  });
  autoEnableURLSInput.value = Options.autoEnableURLs.join('\n');
  if (Options.dev) {
    document.getElementById('dev').style.display = '';
  }
  initsearch();
}
function createSelectMenu(container, options, selected, localPrefix, callback) {
  container.replaceChildren();
  const wrapper = document.createElement('div');
  wrapper.classList.add('custom-select');
  const trigger = document.createElement('div');
  trigger.classList.add('custom-select-trigger');
  trigger.tabIndex = 0;
  trigger.role = 'combobox';
  trigger.setAttribute('aria-expanded', 'false');
  const selectedLabel = localPrefix !== null ? Localize.getMessage(localPrefix + '_' + (selected || options[0])) : (selected || options[0]);
  trigger.textContent = selectedLabel;
  trigger.dataset.value = selected || options[0];
  const optionsList = document.createElement('div');
  optionsList.classList.add('custom-select-options');
  for (const option of options) {
    const optEl = document.createElement('div');
    optEl.classList.add('custom-select-option');
    optEl.dataset.value = option;
    optEl.textContent = localPrefix !== null ? Localize.getMessage(localPrefix + '_' + option) : option;
    if (option === selected) {
      optEl.classList.add('selected');
    }
    optEl.addEventListener('click', (e) => {
      e.stopPropagation();
      trigger.textContent = optEl.textContent;
      trigger.dataset.value = option;
      optionsList.querySelectorAll('.custom-select-option').forEach((o) => o.classList.remove('selected'));
      optEl.classList.add('selected');
      wrapper.classList.remove('open');
      trigger.setAttribute('aria-expanded', 'false');
      callback({target: {value: option}});
    });
    optionsList.appendChild(optEl);
  }
  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    // Close all other open custom selects
    document.querySelectorAll('.custom-select.open').forEach((s) => {
      if (s !== wrapper) {
        s.classList.remove('open');
        s.querySelector('.custom-select-trigger')?.setAttribute('aria-expanded', 'false');
      }
    });
    const isOpen = wrapper.classList.toggle('open');
    trigger.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    if (isOpen) {
      // Scroll selected into view
      const sel = optionsList.querySelector('.selected');
      if (sel) sel.scrollIntoView({block: 'nearest'});
    }
  });
  trigger.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      trigger.click();
    } else if (e.key === 'Escape') {
      wrapper.classList.remove('open');
      trigger.setAttribute('aria-expanded', 'false');
    }
  });
  wrapper.appendChild(trigger);
  wrapper.appendChild(optionsList);
  container.appendChild(wrapper);
}
// Close custom selects when clicking outside
document.addEventListener('click', () => {
  document.querySelectorAll('.custom-select.open').forEach((s) => {
    s.classList.remove('open');
    s.querySelector('.custom-select-trigger')?.setAttribute('aria-expanded', 'false');
  });
});
function setSelectMenuValue(container, value) {
  const trigger = container.querySelector('.custom-select-trigger');
  if (!trigger) {
    return;
  }
  trigger.dataset.value = value;
  const optionEl = container.querySelector(`.custom-select-option[data-value="${CSS.escape(value)}"]`);
  if (optionEl) {
    trigger.textContent = optionEl.textContent;
    container.querySelectorAll('.custom-select-option').forEach((o) => o.classList.remove('selected'));
    optionEl.classList.add('selected');
  } else {
    trigger.textContent = value;
  }
}
createSelectMenu(daltonizerType, Object.values(DaltonizerTypes), Options.videoDaltonizerType, 'options_video_daltonizer', (e) => {
  Options.videoDaltonizerType = e.target.value;
  if (Options.videoDaltonizerType === DaltonizerTypes.NONE) {
    daltonizerStrength.style.display = 'none';
  } else {
    daltonizerStrength.style.display = '';
  }
  optionChanged();
});
createSelectMenu(clickAction, Object.values(ClickActions), Options.singleClickAction, 'options_general_clickaction', (e) => {
  Options.singleClickAction = e.target.value;
  optionChanged();
});
createSelectMenu(dblclickAction, Object.values(ClickActions), Options.doubleClickAction, 'options_general_clickaction', (e) => {
  Options.doubleClickAction = e.target.value;
  optionChanged();
});
createSelectMenu(tplclickAction, Object.values(ClickActions), Options.tripleClickAction, 'options_general_clickaction', (e) => {
  Options.tripleClickAction = e.target.value;
  optionChanged();
});
createSelectMenu(visChangeAction, Object.values(VisChangeActions), Options.visChangeAction, 'options_general_vischangeaction', (e) => {
  Options.visChangeAction = e.target.value;
  if (Options.visChangeAction === VisChangeActions.MINI_PLAYER) {
    showWhenMiniSelected.style.display = '';
  } else {
    showWhenMiniSelected.style.display = 'none';
  }
  optionChanged();
});
createSelectMenu(colorTheme, Object.values(ColorThemes), Options.colorTheme, 'options_general_color_theme', (e) => {
  Options.colorTheme = e.target.value;
  optionChanged();
});
createSelectMenu(miniPos, Object.values(MiniplayerPositions), Options.miniPos, 'options_general_minipos', (e) => {
  Options.miniPos = e.target.value;
  optionChanged();
});
createSelectMenu(qualityMenu, Object.values(DefaultQualities), Options.defaultQuality, null, (e) => {
  Options.defaultQuality = e.target.value;
  optionChanged();
});
createSelectMenu(godModeBuffer, ['1', '2', '3', '4', '5'], String(Options.godModeBuffer || 3), null, (e) => {
  Options.godModeBuffer = parseInt(e.target.value);
  optionChanged();
});
// createSelectMenu(ytclient, Object.values(YoutubeClients), Options.defaultYoutubeClient, null, (e) => {
//   Options.defaultYoutubeClient = e.target.value;
//   optionChanged();
// });
document.querySelectorAll('.option').forEach((option) => {
  option.addEventListener('click', (e) => {
    if (e.target.tagName !== 'INPUT') {
      const input = option.querySelector('input');
      if (input) {
        if (input.type === 'checkbox') {
          input.click();
        } else {
          input.focus();
        }
      } else {
        const customTrigger = option.querySelector('.custom-select-trigger');
        if (customTrigger) {
          customTrigger.click();
        }
      }
    }
  });
  const input = option.querySelector('input');
  if (input) {
    WebUtils.setupTabIndex(input);
  }
});
document.querySelectorAll('.video-option').forEach((option) => {
  const numberInput = option.querySelector('input.number');
  const rangeInput = option.querySelector('input.range');
  const unit = option.dataset.unit || '%';
  const unitMultiplier = parseInt(option.dataset.multiplier || 100);
  const optionKey = option.dataset.option;
  function numberInputChanged() {
    const value = parseInt(numberInput.value.replace(unit, '')) || 0;
    rangeInput.value = value;
    Options[optionKey] = (option.dataset.nolimits ? value : parseInt(rangeInput.value)) / unitMultiplier;
    optionChanged();
  }
  function rangeInputChanged() {
    numberInput.value = rangeInput.value + unit;
    Options[optionKey] = parseInt(rangeInput.value) / unitMultiplier;
    optionChanged();
  }
  numberInput.addEventListener('change', numberInputChanged);
  numberInput.addEventListener('input', numberInputChanged);
  rangeInput.addEventListener('change', rangeInputChanged);
  rangeInput.addEventListener('input', rangeInputChanged);
  rangeInput.addEventListener('dblclick', (e) => {
    Options[optionKey] = DefaultOptions[optionKey];
    rangeInput.value = Math.round(Options[optionKey] * unitMultiplier);
    numberInput.value = rangeInput.value + unit;
    optionChanged();
  });
});
function createKeybindElement(keybind) {
  const containerElement = document.createElement('div');
  containerElement.classList.add('keybind-container');
  containerElement.classList.add('search-target-remove-keybind');
  const keybindNameElement = document.createElement('div');
  keybindNameElement.classList.add('keybind-name');
  keybindNameElement.classList.add('search-target-keybind');
  const keybindName = keybind.replace(/([A-Z])/g, ' $1').trim();
  keybindNameElement.textContent = keybindName;
  containerElement.appendChild(keybindNameElement);
  const keybindInput = document.createElement('div');
  keybindInput.classList.add('keybind-input');
  keybindInput.classList.add('search-target-keybind');
  keybindInput.tabIndex = 0;
  keybindInput.title = keybindName;
  keybindInput.role = 'button';
  keybindInput.textContent = Options.keybinds[keybind];
  keybindInput.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      return;
    } else if (e.key === 'Escape') {
      keybindInput.textContent = Options.keybinds[keybind] = 'None';
      optionChanged();
      keybindInput.blur();
      return;
    }
    e.stopPropagation();
    e.preventDefault();
    keybindInput.textContent = WebUtils.getKeyString(e);
    Options.keybinds[keybind] = keybindInput.textContent;
    optionChanged();
  });
  keybindInput.addEventListener('keyup', (e) => {
    e.stopPropagation();
    e.preventDefault();
  });
  keybindInput.addEventListener('click', (e) => {
    keybindInput.textContent = 'Press a key';
  });
  keybindInput.addEventListener('blur', (e) => {
    keybindInput.textContent = Options.keybinds[keybind];
  });
  containerElement.appendChild(keybindInput);
  keybindsList.appendChild(containerElement);
}
document.getElementById('welcome').href = EnvUtils.isExtension() ? chrome?.runtime?.getURL('welcome.html') : './../welcome.html';
playMP4URLs.addEventListener('change', () => {
  Options.playMP4URLs = playMP4URLs.checked;
  optionChanged();
});
telegramVideos.addEventListener('change', () => {
  Options.telegramVideos = telegramVideos.checked;
  optionChanged();
});
aggressiveMode.addEventListener('change', () => {
  Options.aggressiveMode = aggressiveMode.checked;
  if (Options.aggressiveMode) {
    showWhenAggressiveMode.style.display = '';
  } else {
    showWhenAggressiveMode.style.display = 'none';
  }
  optionChanged();
});
godMode.addEventListener('change', () => {
  Options.godMode = godMode.checked;
  if (Options.godMode) {
    showWhenGodMode.style.display = '';
  } else {
    showWhenGodMode.style.display = 'none';
  }
  optionChanged();
});
speedAcceleration.addEventListener('change', () => {
  Options.speedAcceleration = speedAcceleration.checked;
  optionChanged();
});
autoSub.addEventListener('change', () => {
  Options.autoEnableBestSubtitles = autoSub.checked;
  optionChanged();
});
playStreamURLs.addEventListener('change', () => {
  Options.playStreamURLs = playStreamURLs.checked;
  optionChanged();
});
analyzeVideos.addEventListener('change', () => {
  Options.analyzeVideos = analyzeVideos.checked;
  optionChanged();
});
diagnosticsEnabled.addEventListener('change', () => {
  Options.diagnosticsEnabled = diagnosticsEnabled.checked;
  optionChanged();
});
downloadAll.addEventListener('change', () => {
  Options.downloadAll = downloadAll.checked;
  optionChanged();
});
previewEnabled.addEventListener('change', () => {
  Options.previewEnabled = previewEnabled.checked;
  optionChanged();
});
storeProgress.addEventListener('change', () => {
  Options.storeProgress = storeProgress.checked;
  optionChanged();
});
autoplayYoutube.addEventListener('change', () => {
  Options.autoplayYoutube = autoplayYoutube.checked;
  optionChanged();
});
neverDetectYT.addEventListener('change', () => {
  Options.neverDetectYT = neverDetectYT.checked;
  optionChanged();
});
autoplayNext.addEventListener('change', () => {
  Options.autoplayNext = autoplayNext.checked;
  sessionStorage.removeItem('autoplayNext');
  optionChanged();
});
ytPlayerID.addEventListener('change', () => {
  Options.youtubePlayerID = ytPlayerID.value.trim();
  optionChanged();
});
maxSpeed.addEventListener('change', () => {
  // parse value, number unit/s
  Options.maxSpeed = StringUtils.getSpeedValue(maxSpeed.value);
  maxSpeed.value = StringUtils.getSpeedString(Options.maxSpeed, true);
  optionChanged();
});
maxSize.addEventListener('change', () => {
  // parse value, number unit
  Options.maxVideoSize = StringUtils.getSizeValue(maxSize.value);
  maxSize.value = StringUtils.getSizeString(Options.maxVideoSize);
  optionChanged();
});
seekStepSize.addEventListener('change', () => {
  Options.seekStepSize = parseFloat(seekStepSize.value);
  optionChanged();
});
replaceDelay.addEventListener('change', () => {
  Options.replaceDelay = parseInt(replaceDelay.value);
  optionChanged();
});
miniSize.addEventListener('change', () => {
  Options.miniSize = Math.min(Math.max(parseFloat(miniSize.value) || 0.25, 0.01), 1);
  optionChanged();
});
maxdownloaders.addEventListener('change', () => {
  Options.maximumDownloaders = parseInt(maxdownloaders.value) || 0;
  optionChanged();
});
mobileMode.addEventListener('change', () => {
  Options.mobileMode = mobileMode.checked;
  if (Options.mobileMode) {
    mobileSwipeOptions.style.display = '';
    document.body.classList.add('mobile-mode');
  } else {
    mobileSwipeOptions.style.display = 'none';
    document.body.classList.remove('mobile-mode');
  }
  optionChanged();
});
alwaysOn.addEventListener('change', () => {
  Options.alwaysOn = alwaysOn.checked;
  optionChanged();
});
torrentMode.addEventListener('change', () => {
  Options.torrentMode = torrentMode.checked;
  optionChanged();
});
swipeSeekDuration.addEventListener('change', () => {
  Options.mobileSwipeSeekDuration = Math.max(1, parseInt(swipeSeekDuration.value) || 10);
  swipeSeekDuration.value = Options.mobileSwipeSeekDuration;
  optionChanged();
});
optionsSearchBar.placeholder = Localize.getMessage('options_search_placeholder');
optionsSearchBar.addEventListener('keyup', () => {
  if (optionsSearchBar.value == '') {
    console.log('Reset search called from searchbar keyup');
    resetSearch();
  } else {
    const searchVal = optionsSearchBar.value;
    console.log(searchWithQuery(searchVal));
  }
});
optionsSearchBar.addEventListener('keydown', () => {
  if (optionsSearchBar.value == '') {
    console.log('Reset search called from searchbar keydown');
    resetSearch();
  } else {
    const searchVal = optionsSearchBar.value;
    console.log(searchWithQuery(searchVal));
  }
});
optionsResetButton.addEventListener('click', () => {
  optionsSearchBar.value = '';
  resetSearch();
});
document.getElementById('resetdefault').addEventListener('click', () => {
  Options.keybinds = JSON.parse(JSON.stringify(DefaultKeybinds));
  keybindsList.replaceChildren();
  for (const keybind in Options.keybinds) {
    if (Object.hasOwn(Options.keybinds, keybind)) {
      createKeybindElement(keybind);
    }
  }
  optionChanged();
});
WebUtils.setupTabIndex(document.getElementById('resetdefault'));
autoEnableURLSInput.addEventListener('change', (e) => {
  Options.autoEnableURLs = autoEnableURLSInput.value.split('\n').map((o)=>o.trim()).filter((o)=>o.length);
  optionChanged();
});
customSourcePatterns.addEventListener('change', (e) => {
  Options.customSourcePatterns = customSourcePatterns.value;
  optionChanged();
});
importButton.addEventListener('click', () => {
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = '.json';
  picker.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target.result;
      const newOptionsObj = JSON.parse(text);
      const newOptions = Utils.mergeOptions(DefaultOptions, newOptionsObj);
      const subtitlesSettings = Utils.mergeOptions(DefaultSubtitlesSettings, newOptionsObj.subtitlesSettings || {});
      const toolSettings = Utils.mergeOptions(DefaultToolSettings, newOptionsObj.toolSettings || {});
      loadOptions(newOptions);
      optionChanged();
      Utils.setConfig('subtitlesSettings', JSON.stringify(subtitlesSettings));
      Utils.setConfig('toolSettings', JSON.stringify(toolSettings));
    };
    reader.readAsText(file);
  });
  document.body.appendChild(picker);
  picker.click();
  picker.remove();
});
exportButton.addEventListener('click', async () => {
  const blob = new Blob([JSON.stringify({
    ...(await Utils.getOptionsFromStorage()),
    subtitlesSettings: await Utils.getSubtitlesSettingsFromStorage(),
    toolSettings: await Utils.loadAndParseOptions('toolSettings', DefaultToolSettings),
  }, null, 2)], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  Utils.downloadURL(url, 'faststream-options.json', true);
  URL.revokeObjectURL(url);
});
function optionChanged() {
  // Centralized save/broadcast
  OptionsStore.replace(Options);
}
const versionDiv = document.getElementById('version');
versionDiv.textContent = `FastStream v${EnvUtils.getVersion()}`;
// if in iframe, add the frame class to body
if (parent !== window) {
  document.body.classList.add('frame');
}
// React to external changes via OptionsStore
OptionsStore.subscribe(() => loadOptions(OptionsStore.get()));
if (EnvUtils.isExtension()) {
  // Also refresh when becoming visible to catch recent changes
  const o = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) loadOptions(OptionsStore.get());
  });
  o.observe(document.body);
  const ratebox = document.getElementById('ratebox');
  document.getElementById('rate').addEventListener('click', (e) => {
    chrome?.storage?.local?.set({
      rateus: 'yes',
    });
    ratebox.style.display = 'none';
    let url;
    if (EnvUtils.isChrome()) {
      url = 'https://chromewebstore.google.com/u/1/detail/faststream-video-player/kkeakohpadmbldjaiggikmnldlfkdfog/reviews';
    } else {
      url = 'https://addons.mozilla.org/en-US/firefox/addon/faststream/reviews/';
    }
    chrome?.tabs?.create({
      url,
    });
  });
  document.getElementById('norate').addEventListener('click', (e) => {
    chrome.storage.local.set({
      rateus: 'no',
    });
    ratebox.style.display = 'none';
  });
  const feedbackbox = document.getElementById('feedbackbox');
  const feedbackyes = document.getElementById('feedback-yes');
  const feedbackno = document.getElementById('feedback-no');
  feedbackyes.addEventListener('click', (e) => {
    chrome.storage.local.set({
      feedback: 'yes',
    });
    feedbackbox.style.display = 'none';
    chrome.tabs.create({
      url: 'https://docs.google.com/forms/d/e/1FAIpQLSfA3T8lmhKO_ih028cP0m67vhH-FaGNkeHE0EsQoyBWztpctA/viewform?usp=sf_link',
    });
  });
  feedbackno.addEventListener('click', (e) => {
    chrome.storage.local.set({
      feedback: 'no',
    });
    feedbackbox.style.display = 'none';
  });
  chrome.storage.local.get('firstuse', (result) => {
    if (!result || !result.firstuse) {
      chrome.storage.local.set({
        firstuse: Date.now(),
      });
    } else {
      // const now = Date.now();
      // const diff = now - result.firstuse;
      // if (diff > 1000 * 60 * 60 * 24 * 3) { // 3 days, ask for feedback
      //   chrome.storage.local.get('feedback', (result) => {
      //     if (!result || !result.feedback) {
      //       feedbackbox.style.display = 'block';
      //     }
      //   });
      // }
    }
  });
  // Don't ask for rating for manual installs
  // SPLICER:NO_PROMO:REMOVE_START
  chrome.storage.local.get('rateus', (result) => {
    if (!result || !result.rateus) {
      ratebox.style.display = 'block';
    }
  });
  // SPLICER:NO_PROMO:REMOVE_END
}
