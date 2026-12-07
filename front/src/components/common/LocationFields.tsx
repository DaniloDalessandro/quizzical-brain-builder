'use client';

import { useEffect, useMemo, useState } from 'react';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const IBGE_URL = 'https://servicodados.ibge.gov.br/api/v1/localidades';
const EMPTY_VALUE = '__none__';

interface IBGEState {
  id: number;
  sigla: string;
  nome: string;
}

interface IBGECity {
  id: number;
  nome: string;
}

interface LocationFieldsProps {
  city: string;
  cityId?: string;
  cityLabel?: string;
  cityClassName?: string;
  disabled?: boolean;
  errors?: {
    city?: string;
    state?: string;
  };
  onCityChange: (city: string) => void;
  onStateChange: (stateCode: string) => void;
  stateCode: string;
  stateId?: string;
  stateLabel?: string;
  stateClassName?: string;
}

export function LocationFields({
  city,
  cityClassName,
  cityId = 'city',
  cityLabel = 'Cidade',
  disabled = false,
  errors,
  onCityChange,
  onStateChange,
  stateCode,
  stateClassName,
  stateId = 'state',
  stateLabel = 'Estado',
}: LocationFieldsProps) {
  const [states, setStates] = useState<IBGEState[]>([]);
  const [cities, setCities] = useState<IBGECity[]>([]);
  const [loadingStates, setLoadingStates] = useState(false);
  const [loadingCities, setLoadingCities] = useState(false);

  useEffect(() => {
    setLoadingStates(true);
    fetch(`${IBGE_URL}/estados?orderBy=nome`)
      .then(res => res.json())
      .then((data: IBGEState[]) => setStates(Array.isArray(data) ? data : []))
      .catch(() => setStates([]))
      .finally(() => setLoadingStates(false));
  }, []);

  useEffect(() => {
    if (!stateCode) {
      setCities([]);
      return;
    }

    setLoadingCities(true);
    fetch(`${IBGE_URL}/estados/${stateCode}/municipios?orderBy=nome`)
      .then(res => res.json())
      .then((data: IBGECity[]) => setCities(Array.isArray(data) ? data : []))
      .catch(() => setCities([]))
      .finally(() => setLoadingCities(false));
  }, [stateCode]);

  const cityExists = useMemo(
    () => !city || cities.some(item => item.nome === city),
    [cities, city],
  );

  return (
    <>
      <div className={`space-y-1.5 ${stateClassName ?? ''}`}>
        <Label htmlFor={stateId}>{stateLabel}</Label>
        <Select
          value={stateCode || EMPTY_VALUE}
          onValueChange={value => {
            const nextState = value === EMPTY_VALUE ? '' : value;
            onStateChange(nextState);
            onCityChange('');
          }}
          disabled={disabled || loadingStates}
        >
          <SelectTrigger id={stateId} className="h-10 rounded-lg">
            <SelectValue placeholder={loadingStates ? 'Carregando estados...' : 'Selecione'} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={EMPTY_VALUE}>Não informar</SelectItem>
            {states.map(state => (
              <SelectItem key={state.id} value={state.sigla}>
                {state.nome} ({state.sigla})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errors?.state && <p className="text-xs text-destructive">{errors.state}</p>}
      </div>

      <div className={`space-y-1.5 ${cityClassName ?? ''}`}>
        <Label htmlFor={cityId}>{cityLabel}</Label>
        <Select
          value={city && cityExists ? city : EMPTY_VALUE}
          onValueChange={value => onCityChange(value === EMPTY_VALUE ? '' : value)}
          disabled={disabled || !stateCode || loadingCities}
        >
          <SelectTrigger id={cityId} className="h-10 rounded-lg">
            <SelectValue
              placeholder={
                !stateCode
                  ? 'Selecione um estado'
                  : loadingCities
                    ? 'Carregando cidades...'
                    : 'Selecione'
              }
            />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={EMPTY_VALUE}>Não informar</SelectItem>
            {cities.map(item => (
              <SelectItem key={item.id} value={item.nome}>
                {item.nome}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errors?.city && <p className="text-xs text-destructive">{errors.city}</p>}
      </div>
    </>
  );
}
