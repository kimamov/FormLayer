/**
 * Shared playground entry: the setup a TYPO3 integrator would ship.
 * Scenario-specific integrator code would live in ./integrator/; none is needed today.
 */
import { initTypo3Forms } from 'formlayer/typo3';
import { registerComboboxPlugin } from 'formlayer-plugin-combobox';
import { registerClientVariantsPlugin } from 'formlayer-plugin-client-variants';
import { registerRepeatablePlugin } from 'formlayer-plugin-repeatable';
import 'formlayer/base.css';
import 'formlayer/theme.css';
import 'formlayer-plugin-combobox/style.css';
import './playground.css';
import { mountDebugPanel } from './debug-panel';

registerComboboxPlugin();
registerClientVariantsPlugin();
registerRepeatablePlugin();

// Server validation uses the built-in TYPO3 transport; forms opt in with
// data-server-validation="client+server" or "server".
const { registry } = initTypo3Forms();
mountDebugPanel(registry);
