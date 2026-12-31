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

namespace DataLogLib.Services
{
    /// <summary>
    /// The anchors of a filter text, the same in all filters (datalog-ui/src/textFilter.ts): a <c>^</c> at the start
    /// or the end of the text anchors it there. "^motor" starts with motor, "current^" ends with current,
    /// "^motor.current^" is the whole text. Without <c>^</c> the filter matches anywhere in the text.
    /// </summary>
    internal readonly struct TextFilterAnchors
    {
        private TextFilterAnchors(string text, bool start, bool end)
        {
            Text = text;
            Start = start;
            End = end;
        }

        /// <summary>The filter text without the anchors; empty when nothing is left to filter.</summary>
        public string Text { get; }

        public bool Start { get; }

        public bool End { get; }

        /// <summary>Trims the query, drops the double quotes and splits off the anchors.</summary>
        public static TextFilterAnchors Parse(string q)
        {
            var text = (q ?? "").Trim().Replace("\"", "");
            var start = text.StartsWith('^');
            if (start)
            {
                text = text.Substring(1);
            }

            var end = text.EndsWith('^');
            if (end)
            {
                text = text.Substring(0, text.Length - 1);
            }

            return new TextFilterAnchors(text, start, end);
        }

        /// <summary>Case-insensitive match of a text without wildcards.</summary>
        public bool Matches(string value)
        {
            value ??= "";
            if (Start && End)
            {
                return value.Equals(Text, StringComparison.OrdinalIgnoreCase);
            }

            if (Start)
            {
                return value.StartsWith(Text, StringComparison.OrdinalIgnoreCase);
            }

            if (End)
            {
                return value.EndsWith(Text, StringComparison.OrdinalIgnoreCase);
            }

            return value.Contains(Text, StringComparison.OrdinalIgnoreCase);
        }
    }
}
