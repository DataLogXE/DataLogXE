/*
DataLogXE - A simple and high performance data logger.
Copyright (C) 2026 datalogxe@gmail.com

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with this program.  If not, see <http://www.gnu.org/licenses/>.
*/

using DataLogApi.Dtos;
using DataLogLib.Common;
using DataLogLib.Models;
using DataLogService;

namespace DataLogApi.Services
{
    /// <summary>
    /// The value mapping tables and which data tag uses which. A table only changes how a value is shown; the archive
    /// keeps the raw values of the source.
    /// </summary>
    public class ValueMapAppService
    {
        public const int MaxAssignIds = 100000;

        private readonly ServiceCtrl _service;
        // The checks of a change (limit, unique name) and the change itself run as one step
        private readonly object _writeLock = new();

        public ValueMapAppService(ServiceCtrl service)
        {
            _service = service;
        }

        public ValueMapListDto GetList()
        {
            var assignments = _service.DataAccess.DataTagValueMapsGet();
            return new ValueMapListDto
            {
                MaxMaps = ValueMapRules.MaxMaps,
                MaxEntries = ValueMapRules.MaxEntries,
                Items = _service.DataAccess.ValueMapGetAll().Select(ToDto).ToList(),
                TagIds = assignments.Select(a => a.TagId).ToList(),
                TagMapIds = assignments.Select(a => a.ValueMapId).ToList()
            };
        }

        public ValueMapDto Create(ValueMapWriteDto dto)
        {
            return Save(0, dto);
        }

        public ValueMapDto Update(int id, ValueMapWriteDto dto)
        {
            return Save(id, dto);
        }

        public void Delete(int id)
        {
            lock (_writeLock)
            {
                _service.DataAccess.ValueMapDelete(id);
            }
        }

        /// <summary>Gives the data tags of the source the table, or the raw values again with a null id.</summary>
        public ValueMapAssignResultDto Assign(ValueMapAssignDto dto)
        {
            if (dto == null)
            {
                throw new ArgumentException("The request body is missing.");
            }

            var ids = (dto.TagIds ?? []).Distinct().ToList();
            if (ids.Count == 0)
            {
                throw new ArgumentException("No data tags were selected.");
            }

            if (ids.Count > MaxAssignIds)
            {
                throw new ArgumentException($"At most {MaxAssignIds} data tags can be changed at once.");
            }

            return new ValueMapAssignResultDto
            {
                Changed = _service.DataAccess.DataTagsSetValueMap(dto.DataSourceId, ids, dto.ValueMapId)
            };
        }

        /// <summary>For each of the data tags with a mapping table the entries of it.</summary>
        public Dictionary<int, List<ValueMapEntryModel>> GetEntriesByTag(IReadOnlyCollection<int> tagIds)
        {
            var result = new Dictionary<int, List<ValueMapEntryModel>>();
            var assignments = _service.DataAccess.DataTagValueMapsGet(tagIds);
            if (assignments.Count == 0)
            {
                return result;
            }

            var maps = _service.DataAccess.ValueMapGetAll().ToDictionary(map => map.Id);
            foreach (var (tagId, mapId) in assignments)
            {
                if (maps.TryGetValue(mapId, out var map))
                {
                    result[tagId] = map.Entries;
                }
            }

            return result;
        }

        private ValueMapDto Save(int id, ValueMapWriteDto dto)
        {
            if (dto == null)
            {
                throw new ArgumentException("The request body is missing.");
            }

            var (name, entries) = ValueMapRules.Validate(
                dto.Name,
                (dto.Entries ?? []).Select(entry => entry == null
                    ? null
                    : new ValueMapEntryModel
                    {
                        // A missing number is not a value of the table
                        From = entry.From ?? double.NaN,
                        To = entry.To ?? entry.From ?? double.NaN,
                        Display = entry.Display,
                        Color = entry.Color
                    }).ToList());
            lock (_writeLock)
            {
                if (id == 0 && _service.DataAccess.ValueMapGetAll().Count >= ValueMapRules.MaxMaps)
                {
                    throw new InvalidOperationException($"At most {ValueMapRules.MaxMaps} mapping tables are allowed.");
                }

                var savedId = _service.DataAccess.ValueMapSave(new ValueMapModel { Id = id, Name = name, Entries = entries });
                return ToDto(_service.DataAccess.ValueMapGetAll().First(map => map.Id == savedId));
            }
        }

        private static ValueMapDto ToDto(ValueMapModel map)
        {
            return new ValueMapDto
            {
                Id = map.Id,
                Name = map.Name,
                TagCount = map.TagCount,
                Entries = map.Entries.Select(entry => new ValueMapEntryDto
                {
                    From = entry.From,
                    To = entry.To,
                    Display = entry.Display,
                    Color = entry.Color
                }).ToList()
            };
        }
    }
}
