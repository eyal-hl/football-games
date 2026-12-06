import css from './FilterSelectorDropDown.module.css';
import { Criterion, CriterionRef } from '../../../utils/interfaces';
import { FormControl, InputLabel, MenuItem, Select } from '@mui/material';
import { useState } from 'react';
import { fetch_criteria } from '../../../utils/api';
import { defaultPresets } from '../../../utils/consts';

interface FiltersSelectorDropDownProps {
  onChange: (criteria: Criterion[]) => void;
}

const FiltersSelectorDropDown = ({ onChange }: FiltersSelectorDropDownProps) => {
  const [selectedFilters, setSelectedFilters] = useState<string>('default');
  // Custom Presets can be stored by hand in localStorage, in the same {type, code} shape as defaultPresets.json.
  const localStoragePresets = localStorage.getItem('criterionPresets');
  const presets: { [name: string]: CriterionRef[] } = localStoragePresets
    ? JSON.parse(localStoragePresets)
    : defaultPresets;
  const handlePresetChange = async (preset: string) => {
    setSelectedFilters(preset);
    onChange(await fetch_criteria(presets[preset]));
  };

  return (
    <FormControl className={css.filterSelectorDropDown}>
      <InputLabel id="demo-simple-select-label">Filters</InputLabel>
      <Select
        className={css.select}
        labelId="demo-simple-select-label"
        id="demo-simple-select"
        value={selectedFilters}
        label="Filters"
        defaultValue={'default'}
        onChange={(e) => handlePresetChange(e.target.value as string)}
      >
        {Object.keys(presets).map((preset) => (
          <MenuItem key={preset} value={preset}>
            {preset}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
};

export default FiltersSelectorDropDown;
